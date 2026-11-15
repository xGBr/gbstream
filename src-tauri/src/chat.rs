use anyhow::Result;
use futures_util::{SinkExt, StreamExt};
use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tokio_tungstenite::{connect_async, tungstenite::Message};

#[derive(Debug, Clone, Serialize)]
pub struct UnifiedChatMessage {
    pub id: String,
    pub platform: String,
    pub author: String,
    pub color: String,
    pub content: String,
    pub timestamp_ms: u64,
}

/// Conecta via WebSocket anônimo (justinfan) ao IRC da Twitch em tempo real
/// e encaminha cada mensagem parsed para a janela Tauri via evento `chat://message`.
pub async fn listen_twitch_irc(app: AppHandle, channel: String) -> Result<()> {
    let clean_channel = channel.trim().trim_start_matches('#').to_lowercase();
    let (ws_stream, _) = connect_async("wss://irc-ws.chat.twitch.tv:443").await?;
    let (mut write, mut read) = ws_stream.split();

    write
        .send(Message::Text(
            "CAP REQ :twitch.tv/tags twitch.tv/commands".into(),
        ))
        .await?;
    write.send(Message::Text("NICK justinfan74821".into())).await?;
    write
        .send(Message::Text(format!("JOIN #{}", clean_channel).into()))
        .await?;

    while let Some(msg) = read.next().await {
        if let Ok(Message::Text(raw)) = msg {
            for line in raw.lines() {
                if line.starts_with("PING") {
                    let _ = write.send(Message::Text("PONG :tmi.twitch.tv".into())).await;
                    continue;
                }
                if let Some(parsed) = parse_twitch_privmsg(line) {
                    let _ = app.emit("chat://message", parsed);
                }
            }
        }
    }

    Ok(())
}

fn parse_twitch_privmsg(line: &str) -> Option<UnifiedChatMessage> {
    let privmsg_idx = line.find(" PRIVMSG ")?;
    let after_privmsg = &line[privmsg_idx + 9..];
    let colon_idx = after_privmsg.find(" :")?;
    let content = after_privmsg[colon_idx + 2..].trim().to_string();

    let mut author = "Viewer".to_string();
    let mut color = "#A855F7".to_string();

    if line.starts_with('@') {
        if let Some(space_idx) = line.find(' ') {
            for tag in line[1..space_idx].split(';') {
                if let Some(val) = tag.strip_prefix("display-name=") {
                    if !val.is_empty() {
                        author = val.to_string();
                    }
                } else if let Some(val) = tag.strip_prefix("color=") {
                    if !val.is_empty() {
                        color = val.to_string();
                    }
                }
            }
        }
    }

    Some(UnifiedChatMessage {
        id: format!("tw-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis()),
        platform: "twitch".to_string(),
        author,
        color,
        content,
        timestamp_ms: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64,
    })
}
