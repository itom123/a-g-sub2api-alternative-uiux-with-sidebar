#!/usr/bin/env bash
# The existing launch environment supplies the binary's environment unchanged.
# Handover drains one predecessor; stopping the wrapper itself is always fast.
set -euo pipefail

binary="${1:?path to the service binary is required}"
shift || true

grace="${SHUTDOWN_GRACE_SECONDS:-5}"
if [[ ! "$grace" =~ ^[+-]?[0-9]+$ || "$grace" == -* ]]; then
  grace=5
else
  grace="${grace#+}"
  while [[ ${#grace} -gt 1 && "$grace" == 0* ]]; do grace="${grace#0}"; done
  # Match the backend's signed64-bit integer parser without shell overflow.
  if [[ ${#grace} -gt 19 || ( ${#grace} -eq 19 && "$grace" > 9223372036854775807 ) ]]; then
    grace=5
  elif [[ ${#grace} -gt 3 ]]; then
    grace=600
  else
    grace=$((10#$grace))
    if (( grace < 5 )); then grace=5; fi
    if (( grace > 600 )); then grace=600; fi
  fi
fi

child_pid=''
drain_pid=''
drain_until=0
running_signature=''
stop_requested=0
stop_until=0
stop_kill_until=0
last_status=0

log() { printf 'sub2api-wrapper event=%s pid=%s status=%s\n' "$1" "${2:-0}" "${3:-0}" >&2; }

file_signature() {
  if [[ "$(uname -s)" == Darwin ]]; then
    stat -f '%m:%z' "$binary"
  else
    stat -c '%Y:%s' "$binary"
  fi
}

owned_running() {
  local wanted="${1:-}" listed
  [[ -n "$wanted" ]] || return 1
  listed="$(jobs -pr)"
  case $'\n'"$listed"$'\n' in
    *$'\n'"$wanted"$'\n'*) return 0 ;;
  esac
  return 1
}

signal_child() {
  if owned_running "${1:-}"; then kill "-$2" "$1" 2>/dev/null || true; fi
  return 0
}

reap() {
  last_status=0
  wait "$1" || last_status=$?
  log reaped "$1" "$last_status"
}

reap_drainer() {
  if [[ -n "$drain_pid" ]] && ! owned_running "$drain_pid"; then
    reap "$drain_pid"
    drain_pid=''
  fi
  return 0
}

finish_drainer() {
  [[ -n "$drain_pid" ]] || return 0
  log "$1" "$drain_pid"
  signal_child "$drain_pid" TERM
  local until=$((SECONDS + 1))
  while owned_running "$drain_pid" && (( SECONDS < until )); do sleep 0.1; done
  if owned_running "$drain_pid"; then
    log drain_kill "$drain_pid"
    signal_child "$drain_pid" KILL
  fi
  until=$((SECONDS + 2))
  while owned_running "$drain_pid" && (( SECONDS < until )); do sleep 0.1; done
  if owned_running "$drain_pid"; then log drain_unreaped "$drain_pid"; return 70; fi
  reap_drainer
}

request_stop() {
  if (( ! stop_requested )); then
    stop_requested=1
    # The loaded macOS job has a 5s exit timeout. Allow at most 2s for
    # foreground debounce/trap latency and 2s here; never reuse long drain.
    stop_until=$((SECONDS + 1))
    stop_kill_until=$((SECONDS + 2))
    log "${1:-external_stop}" "$child_pid"
  fi
  signal_child "$child_pid" TERM
  signal_child "$drain_pid" TERM
}

fast_cleanup() {
  request_stop exit_cleanup
  while owned_running "$child_pid" || owned_running "$drain_pid"; do
    if (( SECONDS >= stop_until )); then
      signal_child "$child_pid" KILL
      signal_child "$drain_pid" KILL
    fi
    if (( SECONDS >= stop_kill_until )); then log fast_stop_unreaped; return 70; fi
    sleep 0.1
  done
  if [[ -n "$child_pid" ]]; then reap "$child_pid"; child_pid=''; fi
  reap_drainer
}

on_exit() {
  local status=$?
  trap - EXIT
  fast_cleanup || status=70
  return "$status"
}
trap request_stop TERM INT HUP
trap on_exit EXIT

start_child() {
  # Read only after any debounce, so a rollback during debounce coalesces.
  running_signature="$(file_signature)"
  "$binary" "$@" &
  child_pid=$!
  log child_start "$child_pid"
}

log wrapper_start "$$"
start_child "$@"
while :; do
  reap_drainer
  if (( stop_requested )); then fast_cleanup; exit 0; fi
  if [[ -n "$drain_pid" ]] && (( SECONDS >= drain_until )); then
    finish_drainer drain_timeout
  fi
  if ! owned_running "$child_pid"; then
    reap "$child_pid"
    child_pid=''
    # Preserve crash/KeepAlive semantics when there is no predecessor to own.
    if [[ -z "$drain_pid" ]]; then exit "$last_status"; fi
    # Keep supervising the draining predecessor while a failed successor is
    # retried, including when the controller restores the previous binary.
    sleep 1
    if (( ! stop_requested )); then start_child "$@"; fi
    continue
  fi
  sleep 1
  if (( stop_requested )); then continue; fi
  if [[ "$(file_signature)" != "$running_signature" ]]; then
    sleep 2  # allow the updater's response to complete, as before
    if (( stop_requested )); then continue; fi
    reap_drainer
    if owned_running "$child_pid"; then
      # A rapid second handover may cut the oldest stream; never accumulate
      # more than one draining predecessor or block controller rollback.
      finish_drainer drain_preempted
      drain_pid="$child_pid"
      drain_until=$((SECONDS + grace + 30))
      log handover_term "$drain_pid"
      signal_child "$drain_pid" TERM
    else
      reap "$child_pid"
    fi
    child_pid=''
    # Do not wait for the predecessor. The backend retries bind before jobs.
    start_child "$@"
  fi
done
