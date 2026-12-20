use super::*;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};

// The crate's set_activity only writes a frame. Wait for Discord's matching reply
// before updating the preview or suppressing a repeated payload.
fn accepted(reply: &Value, nonce: &str) -> Result<bool, String> {
    if reply["nonce"].as_str() != Some(nonce) {
        return Ok(false);
    }
    if reply["evt"] == "ERROR" {
        return Err(format!(
            "Discord rejected the activity: {}",
            reply["data"]["message"]
                .as_str()
                .unwrap_or("invalid activity")
        ));
    }
    Ok(reply["cmd"] == "SET_ACTIVITY")
}

pub(super) fn publish(
    mut rpc: DiscordIpcClient,
    activity: Value,
) -> Result<DiscordIpcClient, String> {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    let nonce = NEXT.fetch_add(1, Ordering::Relaxed).to_string();
    let (tx, rx) = std::sync::mpsc::sync_channel(1);
    std::thread::spawn(move || {
        let result = (|| {
            rpc.send(
                json!({"cmd":"SET_ACTIVITY","nonce":nonce,"args":{
                    "pid":std::process::id(),"activity":activity
                }}),
                1,
            )
            .map_err(|e| e.to_string())?;
            loop {
                let (op, reply) = rpc.recv().map_err(|e| e.to_string())?;
                match op {
                    2 => return Err("Discord closed the connection".into()),
                    3 => rpc.send(reply, 4).map_err(|e| e.to_string())?,
                    1 if accepted(&reply, &nonce)? => return Ok(rpc),
                    _ => {}
                }
            }
        })();
        let _ = tx.send(result);
    });
    rx.recv_timeout(Duration::from_secs(4))
        .map_err(|_| "Discord did not confirm the activity".to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn verifies_the_matching_discord_response() {
        assert!(!accepted(&json!({"nonce":"1","cmd":"SET_ACTIVITY"}), "2").unwrap());
        assert!(accepted(
            &json!({"nonce":"2","cmd":"SET_ACTIVITY","evt":"ERROR","data":{"message":"bad state"}}),
            "2"
        )
        .unwrap_err()
        .contains("bad state"));
        assert!(accepted(&json!({"nonce":"2","cmd":"SET_ACTIVITY","evt":null}), "2").unwrap());
    }
}
