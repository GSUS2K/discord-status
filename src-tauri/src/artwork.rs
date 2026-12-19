use super::*;
use axum::{body::Bytes, http::HeaderMap};

const HOST: &str = "https://basepic.com/api/v1/images";
const LIMIT: usize = 6 * 1024 * 1024;

#[derive(Deserialize, Serialize)]
pub(super) struct Hosted {
    id: String,
    image_url: String,
    delete_key: String,
    expires_at: Option<String>,
}

#[derive(Deserialize)]
pub(super) struct Removal {
    id: String,
    token: String,
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(40))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent(concat!(
            "DiscordStatusCompanion/",
            env!("CARGO_PKG_VERSION")
        ))
        .build()
        .map_err(|_| "Cannot start HTTPS client.".into())
}

fn valid_id(id: &str) -> bool {
    (1..=64).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

fn validate_image(bytes: &[u8]) -> Result<(), String> {
    if bytes.len() > LIMIT || !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("Choose a PNG under 6 MB after resizing.".into());
    }
    Ok(())
}

async fn upload(bytes: Vec<u8>) -> Result<Hosted, String> {
    validate_image(&bytes)?;
    // BasePic keeps uploads until deleted when expires_in_days is omitted.
    let response = client()?
        .post(format!("{HOST}?filename=artwork.png"))
        .header("Content-Type", "image/png")
        .body(bytes)
        .send()
        .await
        .map_err(|_| "Cannot reach BasePic. Check your connection or use an HTTPS link.")?;
    if response.status().as_u16() == 429 {
        return Err("Free upload limit reached. Try later or use an HTTPS link.".into());
    }
    if !response.status().is_success() {
        return Err(format!(
            "BasePic rejected the image ({}).",
            response.status()
        ));
    }
    let item: Hosted = response
        .json()
        .await
        .map_err(|_| "Invalid image host response.")?;
    if !valid_id(&item.id)
        || item.delete_key.is_empty()
        || discord_external_image_url(&item.image_url).is_none()
    {
        return Err("The host returned an unusable link.".into());
    }
    Ok(item)
}

async fn remove(item: Removal) -> Result<(), String> {
    if !valid_id(&item.id) || item.token.is_empty() || item.token.len() > 512 {
        return Err("Invalid image record.".into());
    }
    let status = client()?
        .delete(format!("{HOST}/{}", item.id))
        .header("X-Delete-Key", item.token)
        .send()
        .await
        .map_err(|_| "Cannot reach BasePic.")?
        .status();
    if status.is_success() || status.as_u16() == 404 {
        Ok(())
    } else {
        Err("Image deletion failed.".into())
    }
}

#[tauri::command]
pub(super) async fn upload_artwork(request: tauri::ipc::Request<'_>) -> Result<Hosted, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected PNG data.".into());
    };
    upload(bytes.clone()).await
}

#[tauri::command]
pub(super) async fn remove_artwork(item: Removal) -> Result<(), String> {
    remove(item).await
}

// The rest of the local API permits website origins. Only extension pages
// may use these routes. No filesystem paths or caller-specified hosts.
fn extension_page(headers: &HeaderMap) -> bool {
    headers
        .get("origin")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("chrome-extension://"))
        .is_some_and(|id| id.len() == 32 && id.bytes().all(|b| (b'a'..=b'p').contains(&b)))
        && headers.get("x-status-artwork").is_some_and(|v| v == "1")
}

pub(super) async fn web_upload(
    headers: HeaderMap,
    bytes: Bytes,
) -> Result<Json<Hosted>, (StatusCode, String)> {
    if !extension_page(&headers) {
        return Err((StatusCode::FORBIDDEN, "Extension only".into()));
    }
    upload(bytes.to_vec())
        .await
        .map(Json)
        .map_err(|e| (StatusCode::BAD_GATEWAY, e))
}

pub(super) async fn web_remove(
    headers: HeaderMap,
    Json(item): Json<Removal>,
) -> Result<StatusCode, (StatusCode, String)> {
    if !extension_page(&headers) {
        return Err((StatusCode::FORBIDDEN, "Extension only".into()));
    }
    remove(item)
        .await
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(|e| (StatusCode::BAD_GATEWAY, e))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_foreign_origins_and_invalid_uploads() {
        let mut headers = HeaderMap::new();
        headers.insert("x-status-artwork", "1".parse().unwrap());
        assert!(!extension_page(&headers));
        headers.insert("origin", "https://example.com".parse().unwrap());
        assert!(!extension_page(&headers));
        headers.insert(
            "origin",
            "chrome-extension://ekobpekegflobmheipgceigkldggkakd"
                .parse()
                .unwrap(),
        );
        assert!(extension_page(&headers));
        assert!(validate_image(b"not a PNG").is_err());
        assert!(!valid_id("../bad"));
    }
}
