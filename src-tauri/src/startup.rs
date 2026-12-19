use std::io::{self, ErrorKind};
use std::time::{SystemTime, UNIX_EPOCH};
use winreg::enums::{HKEY_CURRENT_USER, REG_BINARY};
use winreg::{RegKey, RegValue};

const NAME: &str = "Discord Status Companion";
const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVAL: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";

fn optional<T>(value: io::Result<T>) -> io::Result<Option<T>> {
    match value {
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        other => other.map(Some),
    }
}

fn command() -> io::Result<String> {
    let exe = std::env::current_exe()?;
    Ok(format!("\"{}\" --background", exe.display()))
}

// Windows stores a DWORD followed by a FILETIME. Preserve existing records on
// install and launch, including policy-controlled or unfamiliar states.
fn approval(enabled: bool) -> RegValue {
    let mut bytes = vec![0u8; 12];
    bytes[0] = if enabled { 2 } else { 3 };
    if !enabled {
        let elapsed = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default();
        let ticks = 116_444_736_000_000_000u64 + (elapsed.as_nanos() / 100) as u64;
        bytes[4..].copy_from_slice(&ticks.to_le_bytes());
    }
    RegValue {
        vtype: REG_BINARY,
        bytes,
    }
}

fn read(run: &RegKey, approved: &RegKey) -> io::Result<bool> {
    if optional(run.get_raw_value(NAME))?.is_none() {
        return Ok(false);
    }
    let value = optional(approved.get_raw_value(NAME))?;
    Ok(value.map_or(true, |v| matches!(v.bytes.first(), Some(2 | 6))))
}

pub fn enabled() -> io::Result<bool> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let Some(run) = optional(user.open_subkey(RUN))? else {
        return Ok(false);
    };
    let Some(approved) = optional(user.open_subkey(APPROVAL))? else {
        return Ok(optional(run.get_raw_value(NAME))?.is_some());
    };
    read(&run, &approved)
}

fn register(run: &RegKey, approved: &RegKey, path: &str, choice: Option<bool>) -> io::Result<bool> {
    let old = optional(run.get_value::<String, _>(NAME))?;
    // Set the disabled flag before creating a new launch command.
    if let Some(enabled) = choice.or_else(|| old.is_none().then_some(false)) {
        approved.set_raw_value(NAME, &approval(enabled))?;
    }
    if old.as_deref() != Some(path) {
        run.set_value(NAME, &path)?;
    }
    read(run, approved)
}

pub fn sync(choice: Option<bool>) -> io::Result<bool> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let (run, _) = user.create_subkey(RUN)?;
    let (approved, _) = user.create_subkey(APPROVAL)?;
    register(&run, &approved, &command()?, choice)
}

pub fn remove() -> io::Result<()> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let (run, _) = user.create_subkey(RUN)?;
    if optional(run.get_value::<String, _>(NAME))?.as_deref() == Some(command()?.as_str()) {
        run.delete_value(NAME)?;
        let (approved, _) = user.create_subkey(APPROVAL)?;
        optional(approved.delete_value(NAME))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn startup_lifecycle_in_isolated_registry() -> io::Result<()> {
        let user = RegKey::predef(HKEY_CURRENT_USER);
        let key = format!(r"Software\DiscordStatusTest-{}", std::process::id());
        let (root, _) = user.create_subkey(&key)?;
        let (run, _) = root.create_subkey("Run")?;
        let (approved, _) = root.create_subkey("Approved")?;
        let exe = r#""C:\Program Files\Discord Status Companion.exe""#;
        assert!(!register(&run, &approved, exe, None)?);
        assert_eq!(run.get_value::<String, _>(NAME)?, exe);
        assert_eq!(approved.get_raw_value(NAME)?.bytes[0], 3);
        assert!(register(&run, &approved, exe, Some(true))?);
        assert!(register(&run, &approved, "updated", None)?);
        approved.set_raw_value(NAME, &approval(false))?;
        assert!(!register(&run, &approved, exe, None)?);
        assert!(!register(&run, &approved, exe, Some(false))?);
        assert_eq!(run.get_value::<String, _>(NAME)?, exe);
        user.delete_subkey_all(&key)
    }
}
