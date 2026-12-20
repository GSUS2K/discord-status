use super::*;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct AppRule {
    name: String,
    privacy: String,
    icon: String,
    #[serde(default)]
    profile: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(super) struct Link {
    pub label: String,
    pub url: String,
}

pub(super) fn valid_url(value: &str) -> bool {
    value.len() <= 512
        && tauri::Url::parse(value).is_ok_and(|url| {
            url.scheme() == "https"
                && url.host_str().is_some()
                && url.username().is_empty()
                && url.password().is_none()
        })
}

pub(super) fn valid_links(links: &[Link]) -> bool {
    links.len() <= 2
        && links.iter().all(|b| {
            !b.label.trim().is_empty() && b.label.chars().count() <= 32 && valid_url(&b.url)
        })
}

pub(super) fn validate_custom(request: &CustomActivityRequest) -> Result<(), String> {
    if request.title.trim().is_empty() || !valid_links(&request.buttons) {
        return Err("Enter a title and up to two labeled HTTPS links.".into());
    }
    custom_image(&request.thumbnail_url)?;
    custom_image(&request.icon_url)?;
    if request.expires_at.is_some_and(|end| end <= now_millis()) {
        return Err("The end time has passed.".into());
    }
    Ok(())
}

fn rule_for<'a>(rules: &'a [AppRule], name: &str) -> Option<&'a AppRule> {
    rules.iter().find(|r| r.name.eq_ignore_ascii_case(name))
}

pub(super) fn filter_app(mut app: SystemActivity, rules: &[AppRule]) -> Option<SystemActivity> {
    if let Some(rule) = rule_for(rules, &app.app_name) {
        match rule.privacy.as_str() {
            "normal" => {
                if !rule.profile.trim().is_empty() {
                    app.window_title = None;
                    app.details = rule.profile.trim().chars().take(100).collect();
                }
            },
            "name" => {
                app.window_title = None;
                app.details = format!("Using {}", app.app_name);
            }
            _ => return None,
        }
        app.artwork =
            discord_external_image_url(&rule.icon).or_else(|| system_thumbnail(&app.app_name));
    }
    Some(app)
}

pub(super) fn filter_apps(apps: Vec<SystemActivity>, rules: &[AppRule]) -> Vec<SystemActivity> {
    apps.into_iter()
        .filter_map(|app| filter_app(app, rules))
        .collect()
}

pub(super) fn can_publish(rules: &[AppRule], name: &str, details: &str) -> bool {
    match rule_for(rules, name).map(|r| r.privacy.as_str()) {
        None | Some("normal") => true,
        Some("name") => details == format!("Using {name}"),
        _ => false,
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Schedule {
    start_at: i64,
    request: CustomActivityRequest,
}

fn schedule_path() -> Result<PathBuf, String> {
    settings_path()
        .map(|p| p.with_file_name("scheduled-status.json"))
        .ok_or("No settings directory".into())
}

pub(super) fn read_schedule() -> Option<Schedule> {
    serde_json::from_slice(&fs::read(schedule_path().ok()?).ok()?).ok()
}

fn store_schedule(schedule: &Option<Schedule>) -> Result<(), String> {
    let path = schedule_path()?;
    fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    fs::write(
        path,
        serde_json::to_vec(schedule).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub(super) fn schedule_status(
    state: TauriState<'_, AppState>,
    schedule: Option<Schedule>,
) -> Result<(), String> {
    if let Some(next) = &schedule {
        validate_custom(&next.request)?;
        if next.start_at <= now_millis()
            || next
                .request
                .expires_at
                .is_some_and(|end| end <= next.start_at)
        {
            return Err("Choose a future start time before the end time.".into());
        }
    }
    let mut inner = state.inner.lock().map_err(|e| e.to_string())?;
    store_schedule(&schedule)?;
    inner.scheduled = schedule;
    Ok(())
}

#[tauri::command]
pub(super) fn scheduled_status(
    state: TauriState<'_, AppState>,
) -> Result<Option<Schedule>, String> {
    Ok(state
        .inner
        .lock()
        .map_err(|e| e.to_string())?
        .scheduled
        .clone())
}

#[cfg(windows)]
fn idle_seconds() -> Option<u64> {
    #[repr(C)]
    struct LastInput {
        size: u32,
        tick: u32,
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetLastInputInfo(info: *mut LastInput) -> i32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetTickCount() -> u32;
    }
    let mut input = LastInput {
        size: std::mem::size_of::<LastInput>() as u32,
        tick: 0,
    };
    // LASTINPUTINFO is initialized to the structure size required by Win32.
    unsafe {
        if GetLastInputInfo(&mut input) == 0 {
            return None;
        }
        Some(GetTickCount().wrapping_sub(input.tick) as u64 / 1000)
    }
}

#[cfg(target_os = "macos")]
fn idle_seconds() -> Option<u64> {
    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state: i32, event: u32) -> f64;
    }
    // Combined session state, all input event types.
    Some(unsafe { CGEventSourceSecondsSinceLastEventType(0, u32::MAX) } as u64)
}

#[cfg(target_os = "linux")]
fn idle_seconds() -> Option<u64> {
    Some(
        run_command_text("xprintidle", &[])?
            .trim()
            .parse::<u64>()
            .ok()?
            / 1000,
    )
}

pub(super) fn hide(inner: &mut InnerState) {
    if let Some(rpc) = inner.rpc.as_mut() {
        if let Err(e) = rpc.clear_activity() {
            inner.last_rpc_error = Some(e.to_string());
            inner.rpc_connected = false;
            close_rpc_client(inner.rpc.take());
        }
    }
    inner.last_activity = None;
    inner.sent_presence = None;
}

fn expire(inner: &mut InnerState, now: i64) {
    let mut selected_expired = false;
    let selected = inner.selected_activity_id.as_deref();
    inner.activity_inbox.retain(|entry| {
        let expired = entry.expires_at.is_some_and(|end| end <= now);
        selected_expired |= expired && selected == Some(entry.id.as_str());
        !expired
    });
    if selected_expired {
        inner.selected_activity_id = None;
        hide(inner);
    }
}

pub(super) fn spawn_clock(app: AppHandle, state: AppState) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(3)).await;
            let minutes = state.inner.lock().unwrap().settings.idle_minutes;
            let idle = minutes != 0
                && idle_seconds().is_some_and(|seconds| seconds >= minutes as u64 * 60);
            let now = now_millis();
            let (due, resume) = {
                let mut inner = state.inner.lock().unwrap();
                expire(&mut inner, now);
                // A browser shutdown can prevent Chrome from delivering onRemoved.
                if !extension_seen_recent(inner.last_extension_seen.as_deref()) {
                    inner.activity_inbox.retain(|entry| entry.tab_id.is_none());
                    if inner.selected_activity_id.as_deref().is_some_and(|id| id.starts_with("tab:")) {
                        inner.selected_activity_id = None;
                    }
                    if inner.last_activity.as_ref().is_some_and(|a| a.tab_id.is_some()) {
                        hide(&mut inner);
                    }
                }
                let waking = inner.idle && !idle;
                if idle && !inner.idle {
                    hide(&mut inner);
                }
                inner.idle = idle;
                let due = if inner.scheduled.as_ref().is_some_and(|job| {
                    job.start_at <= now
                        && (inner.rpc_connected
                            || job.request.expires_at.is_some_and(|end| end <= now))
                }) {
                    let job = inner.scheduled.take();
                    let _ = store_schedule(&None);
                    job.filter(|job| job.request.expires_at.is_none_or(|end| end > now))
                } else {
                    None
                };
                let resume = if waking {
                    inner
                        .activity_inbox
                        .iter()
                        .find(|a| Some(&a.id) == inner.selected_activity_id.as_ref())
                        .cloned()
                } else {
                    None
                };
                (due, resume)
            };
            if let Some(job) = due {
                if let Err(e) = publish_custom(&state, job.request) {
                    set_log(&state, e);
                }
                emit_status(&app, &state);
            } else if let Some(entry) = resume {
                let _ = apply_activity_payload(&state, payload_from_activity_entry(&entry));
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn expiry_during_idle_does_not_revive_or_clear_a_replacement() {
        let settings: Settings = serde_json::from_str("{}").unwrap();
        let mut inner = InnerState::new(settings, None);
        inner.idle = true;
        let mut entry = system_activity_entry(&system_activity_snapshot("Code", None, None, ""));
        entry.id = "manual:companion".into();
        entry.expires_at = Some(100);
        inner.selected_activity_id = Some(entry.id.clone());
        inner.activity_inbox.push(entry.clone());
        expire(&mut inner, 99);
        assert!(inner.selected_activity_id.is_some());
        expire(&mut inner, 100);
        assert!(inner.activity_inbox.is_empty() && inner.selected_activity_id.is_none());
        inner.activity_inbox.push(entry);
        inner.selected_activity_id = Some("tab:5".into());
        expire(&mut inner, 101);
        assert_eq!(inner.selected_activity_id.as_deref(), Some("tab:5"));
    }

    #[test]
    fn timed_buttons_survive_report_selection() {
        let activity: IncomingActivity = serde_json::from_value(serde_json::json!({
            "id":"manual:extension", "details":"Preview", "expiresAt":now_millis()+10000,
            "buttons":[{"label":"View","url":"https://example.org"}]
        }))
        .unwrap();
        let restored = payload_from_activity_entry(&activity_entry_from_payload(&activity));
        assert_eq!(restored.buttons[0].label, "View");
        assert_eq!(restored.expires_at, activity.expires_at);
        let mut expired = restored;
        expired.expires_at = Some(1);
        assert!(normalize_activity_report(vec![expired], None).is_empty());
    }

    #[test]
    fn privacy_removes_sensitive_titles_and_blocked_apps() {
        let app = system_activity_snapshot("Code", Some("private".into()), None, "");
        let mut rule = AppRule {
            name: "code".into(),
            profile: "Focus time".into(),
            privacy: "name".into(),
            icon: "https://example.org/logo.png".into(),
        };
        let clean = filter_app(app.clone(), &[rule.clone()]).unwrap();
        assert!(clean.window_title.is_none());
        assert_eq!(clean.details, "Using Code");
        assert_eq!(clean.artwork.unwrap(), rule.icon);
        rule.privacy = "normal".into();
        let profiled = filter_app(app.clone(), &[rule.clone()]).unwrap();
        assert_eq!(profiled.details, "Focus time");
        assert!(profiled.window_title.is_none());
        rule.privacy = "block".into();
        assert!(filter_app(app, &[rule]).is_none());
    }
    #[test]
    fn links_and_expired_status_are_validated() {
        let link = Link {
            label: "Docs".into(),
            url: "https://example.org".into(),
        };
        assert!(valid_links(&[link.clone(), link.clone()]));
        assert!(!valid_links(&vec![link; 3]));
        assert!(!valid_url("javascript:alert(1)"));
        let request: CustomActivityRequest =
            serde_json::from_str(r#"{"title":"Old","message":"","expiresAt":1}"#).unwrap();
        assert!(validate_custom(&request).is_err());
    }
}
