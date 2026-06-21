#!/usr/bin/env bash
# ==========================================================================
# tui-provider-admin.sh — fzf-based TUI for managing AI provider instances
#   enter/→ = edit | ctrl-d = delete | ctrl-n = create | esc = quit
# ==========================================================================
set -euo pipefail

SELF="$0"
SCRIPT_DIR="$(cd "$(dirname "$SELF")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
DB="$PROJECT_DIR/data/database.db"

# ------------------------------------------------------------------
# Dependency checks
# ------------------------------------------------------------------
for dep in fzf sqlite3 jq; do
    command -v "$dep" >/dev/null 2>&1 || { echo "ERROR: $dep is required but not found." >&2; exit 1; }
done

# ------------------------------------------------------------------
# Constants
# ------------------------------------------------------------------
PROVIDER_TYPES=("OLLAMA" "MISTRAL" "OPENAI" "OPENAI_COMPATIBLE")
TIERS=("creator" "admin" "user")

declare -A CAP_LABEL
CAP_LABEL=(
    [chat]="💬 Chat"
    [vision]="👁️  Vision"
    [ocr]="📄 OCR"
    [thinking]="🧠 Thinking"
    [extendedThinking]="🧠 Extended Thinking"
    [tools]="🔧 Tools"
    [memoryCompress]="🗜️  Memory Compress"
    [toolRank]="🏆 Tool Rank"
    [audio]="🔊 Audio"
    [documents]="📁 Documents"
    [outputImages]="🖼️  Output Images"
    [speechToText]="🎤 Speech→Text"
    [textToSpeech]="🔊 Text→Speech"
)

# ------------------------------------------------------------------
# SQL helpers
# ------------------------------------------------------------------
sql()          { sqlite3 -separator $'\t' "$DB" "$@"; }
now()          { date -u +"%Y-%m-%dT%H:%M:%S.000Z"; }
s_escape()     { printf '%s' "${1//\'/\'\'}"; }
json_get()     { sql "SELECT COALESCE(json_extract(configJson, '$.$1'), '') FROM ai_provider_instances WHERE id=$2"; }
json_get_chat(){ sql "SELECT COALESCE(json_extract(configJson, '$.targets.chat.$1'), '') FROM ai_provider_instances WHERE id=$2"; }
json_has()     { [[ -n "$(json_get "$1" "$2")" && "$(json_get "$1" "$2")" != "null" ]]; }

# ------------------------------------------------------------------
# Terminal helpers
# ------------------------------------------------------------------
bold()   { tput bold; echo -n "$*"; tput sgr0; }
red()    { tput setaf 1; echo -n "$*"; tput sgr0; }
green()  { tput setaf 2; echo -n "$*"; tput sgr0; }
yellow() { tput setaf 3; echo -n "$*"; tput sgr0; }
cyan()   { tput setaf 6; echo -n "$*"; tput sgr0; }
gray()   { tput setaf 8; echo -n "$*"; tput sgr0; }
dim()    { tput dim; echo -n "$*"; tput sgr0; }

# ------------------------------------------------------------------
# Preview mode helpers (called via fzf --preview)
# ------------------------------------------------------------------
preview_provider_raw() {
    local raw="$*"
    local id="${raw%% *}"  # first field = ID
    [[ -z "$id" || ! "$id" =~ ^[0-9]+$ ]] && { echo "Select a provider ↑"; exit 0; }
    preview_provider "$id"
}

preview_provider() {
    local id="$1"
    local detail
    detail=$(sql "
        SELECT
            '  ID:          ' || p.id || '\n' ||
            '  Type:        ' || p.providerType || '\n' ||
            '  Display:     ' || p.displayName || '\n' ||
            '  Enabled:     ' || CASE p.enabled WHEN 1 THEN 'Yes' ELSE 'No' END || '\n' ||
            '  Order:       ' || p.sortOrder || '\n' ||
            '  Default:     ' || CASE p.isDefault WHEN 1 THEN 'Yes' ELSE 'No' END || '\n' ||
            '  Updated:     ' || substr(p.updatedAt, 1, 16) || '\n' ||
            '\n  Chat targets:\n' ||
            '    Model:     ' || COALESCE(json_extract(p.configJson, '\$.targets.chat.model'), '—') || '\n' ||
            '    Base URL:  ' || COALESCE(json_extract(p.configJson, '\$.targets.chat.baseUrl'), '—') || '\n' ||
            '    API Key:   ' || CASE
                WHEN json_extract(p.configJson, '\$.targets.chat.apiKey') IS NOT NULL
                THEN substr(COALESCE(json_extract(p.configJson, '\$.targets.chat.apiKey'), ''), 1, 14) || '…'
                ELSE '—'
            END || '\n' ||
            '\n  Other capabilities with own config:\n' ||
            COALESCE(
                (SELECT group_concat('    • ' || key, '\n')
                 FROM json_each(json_extract(p.configJson, '\$.targets'))
                 WHERE key != 'chat' AND value IS NOT NULL AND json_type(value) = 'object'
                   AND (json_extract(value, '\$.model') IS NOT NULL
                     OR json_extract(value, '\$.baseUrl') IS NOT NULL
                     OR json_extract(value, '\$.apiKey') IS NOT NULL)
                ),
                '    (all inherit from chat)'
            ) || '\n' ||
            '\n  Tiers:\n' ||
            '    ' || COALESCE(
                (SELECT group_concat(t.tier, ', ')
                 FROM ai_provider_instance_tiers t
                 WHERE t.providerInstanceId = p.id),
                '—'
            )
        FROM ai_provider_instances p
        WHERE p.id = $id
    ")
    printf "%b
" "$detail"
}

# ------------------------------------------------------------------
# fzf list: providers
# ------------------------------------------------------------------
list_providers_fzf() {
    sql "
        SELECT p.id || ' │ ' ||
               CASE p.enabled WHEN 1 THEN '✅' ELSE '❌' END || ' │ ' ||
               printf('%-18s', p.providerType) || ' │ ' ||
               printf('%-25s', p.displayName) || ' │ ' ||
               COALESCE(json_extract(p.configJson, '\$.targets.chat.model'), '—')
        FROM ai_provider_instances p
        ORDER BY p.sortOrder, p.id
    "
}

# ------------------------------------------------------------------
# Show status message
# ------------------------------------------------------------------
status() {
    echo ""
    echo "  $(green '✓') $*"
    echo ""
    sleep 1
}

error_msg() {
    echo ""
    echo "  $(red '✗') $*"
    echo ""
    read -rp "  Press Enter to continue..."
}

# ------------------------------------------------------------------
# Text input with prefill
# ------------------------------------------------------------------
input() {
    local prompt="$1" default="${2:-}" outvar="$3" is_secret="${4:-0}"
    local display
    if [[ -n "$default" ]]; then
        display="$prompt [$default]: "
    else
        display="$prompt: "
    fi
    local val
    if [[ "$is_secret" == "1" ]]; then
        echo -n "  $display"
        stty -echo
        read -r val
        stty echo
        echo ""
    else
        read -rp "  $display" -e -i "$default" val
    fi
    val="${val:-$default}"
    printf -v "$outvar" '%s' "$val"
}

# ------------------------------------------------------------------
# =====================  EDIT PROVIDER  ==========================
# ------------------------------------------------------------------
edit_provider() {
    local id="$1"
    local name type_
    name=$(sql "SELECT displayName FROM ai_provider_instances WHERE id=$id")
    type_=$(sql "SELECT providerType FROM ai_provider_instances WHERE id=$id")

    local header="Editing: #$id — $(yellow "$name") ($type_)"

    while true; do
        # Build menu dynamically
        local menu=""

        # Info section
        local display cur_enabled cur_sort cur_default
        display=$(sql "SELECT displayName FROM ai_provider_instances WHERE id=$id")
        cur_enabled=$(sql "SELECT enabled FROM ai_provider_instances WHERE id=$id")
        cur_sort=$(sql "SELECT sortOrder FROM ai_provider_instances WHERE id=$id")
        cur_default=$(sql "SELECT isDefault FROM ai_provider_instances WHERE id=$id")

        local enabled_str="Enabled"
        [[ "$cur_enabled" == "1" ]] && enabled_str="✅ Enabled" || enabled_str="❌ Disabled"
        local default_str="Default"
        [[ "$cur_default" == "1" ]] && default_str="⭐ Default" || default_str="  Default"

        menu+="📝 Display Name: $(yellow "$display")"$'\n'
        menu+="${enabled_str}"$'\n'
        menu+="📊 Sort Order: $(yellow "$cur_sort")"$'\n'
        menu+="${default_str}"$'\n'
        menu+="$(dim "─────────────")"$'\n'
        menu+="🎯 Capabilities"$'\n'
        menu+="$(dim "─────────────")"$'\n'
        menu+="👥 Manage Tiers"$'\n'
        menu+="$(dim "─────────────")"$'\n'
        menu+="🗑️  Delete Provider"$'\n'
        menu+="↩️  Back"$'\n'

        local choice
        choice=$(echo "$menu" | fzf \
            --prompt="Edit > " \
            --header="$header" \
            --no-preview \
            --height=16 \
            --ansi \
        ) || break

        case "${choice%%$'\n'*}" in
            "📝 Display Name:"*)
                local new_name
                input "New display name" "$display" new_name
                [[ -n "$new_name" ]] || continue
                sql "UPDATE ai_provider_instances SET displayName='$(s_escape "$new_name")', updatedAt='$(now)' WHERE id=$id"
                status "Display name → $new_name"
                ;;
            "✅ Enabled"*|"❌ Disabled"*)
                local new_enabled
                if [[ "$cur_enabled" == "1" ]]; then
                    echo -n "  $(yellow 'Disable? [y/N]') "
                    read -r ans
                    [[ "${ans,,}" == "y" ]] && new_enabled=0 || continue
                else
                    echo -n "  $(green 'Enable? [y/N]') "
                    read -r ans
                    [[ "${ans,,}" == "y" ]] && new_enabled=1 || continue
                fi
                sql "UPDATE ai_provider_instances SET enabled=$new_enabled, updatedAt='$(now)' WHERE id=$id"
                [[ "$new_enabled" == "1" ]] && status "Enabled" || status "Disabled"
                ;;
            "📊 Sort Order:"*)
                local new_sort
                input "Sort order (number)" "$cur_sort" new_sort
                [[ "$new_sort" =~ ^[0-9]+$ ]] || { error_msg "Must be a number"; continue; }
                sql "UPDATE ai_provider_instances SET sortOrder=$new_sort, updatedAt='$(now)' WHERE id=$id"
                status "Sort order → $new_sort"
                ;;
            "⭐ Default"*|"  Default"*)
                if [[ "$cur_default" == "1" ]]; then
                    sql "UPDATE ai_provider_instances SET isDefault=0 WHERE id=$id"
                    status "Unset as default"
                else
                    sql "UPDATE ai_provider_instances SET isDefault=0; UPDATE ai_provider_instances SET isDefault=1, updatedAt='$(now)' WHERE id=$id"
                    status "Set as default"
                fi
                ;;
            "🎯 Capabilities"|$"🎯 Capabilities")
                edit_capabilities "$id"
                ;;
            "👥 Manage Tiers"|$"👥 Manage Tiers")
                edit_tiers "$id"
                ;;
            "🗑️  Delete Provider"|$"🗑️  Delete Provider")
                echo ""
                echo "  $(red '⚠️  DELETE provider #$id — $name?')"
                echo -n "  Type $(red 'yes') to confirm: "
                read -r ans
                if [[ "$ans" == "yes" ]]; then
                    sql "DELETE FROM ai_provider_instance_tiers WHERE providerInstanceId=$id"
                    sql "DELETE FROM ai_provider_instances WHERE id=$id"
                    status "Deleted provider #$id"
                    return
                else
                    status "Cancelled"
                fi
                ;;
            "↩️  Back"|$"↩️  Back"|"Back"*)
                break
                ;;
        esac
    done
}

# ------------------------------------------------------------------
# Edit capabilities
# ------------------------------------------------------------------
edit_capabilities() {
    local id="$1"
    local type_ name chat_model
    type_=$(sql "SELECT providerType FROM ai_provider_instances WHERE id=$id")
    name=$(sql "SELECT displayName FROM ai_provider_instances WHERE id=$id")
    chat_model=$(json_get_chat "model" "$id")

    local header_escaped="Capabilities: #$id — $name  (chat fallback: $chat_model)"

    while true; do
        local caps_menu=""
        for cap in "${!CAP_LABEL[@]}"; do
            local cap_key="targets.$cap"
            local cap_model cap_base cap_key_present inherits
            cap_model=$(json_get "$cap_key.model" "$id")
            cap_base=$(json_get "$cap_key.baseUrl" "$id")
            cap_key_present=$(json_get "$cap_key.apiKey" "$id")

            if [[ "$cap" == "chat" ]]; then
                # Chat is always present
                caps_menu+="${CAP_LABEL[$cap]}: $(green "$cap_model")"
                [[ -n "$cap_base" && "$cap_base" != "null" ]] && caps_menu+=" @ $cap_base"
                caps_menu+=$'\n'
            elif [[ -n "$cap_model" && "$cap_model" != "null" ]]; then
                # Has own config
                caps_menu+="${CAP_LABEL[$cap]}: $(green "$cap_model")"
                [[ -n "$cap_base" && "$cap_base" != "null" ]] && caps_menu+=" @ $cap_base"
                [[ -n "$cap_key_present" && "$cap_key_present" != "null" ]] && caps_menu+=" $(dim '[key]')"
                caps_menu+=$'\n'
            else
                # Inherits from chat
                caps_menu+="${CAP_LABEL[$cap]}: $(gray "$chat_model (from chat)")"$'\n'
            fi
        done
        caps_menu+="↩️  Back"

        local choice
        choice=$(echo "$caps_menu" | fzf \
            --prompt="Capability > " \
            --header="$header_escaped" \
            --no-preview \
            --height=18 \
            --ansi \
        ) || break

        if [[ "$choice" == "↩️  Back" || "$choice" == *"Back"* ]]; then
            break
        fi

        # Extract capability key from selection
        local sel_cap=""
        for cap in "${!CAP_LABEL[@]}"; do
            if [[ "$choice" == "${CAP_LABEL[$cap]}"* ]]; then
                sel_cap="$cap"
                break
            fi
        done
        [[ -z "$sel_cap" ]] && continue

        edit_single_capability "$id" "$sel_cap" "$type_"
    done
}

# ------------------------------------------------------------------
# Edit single capability's model/baseUrl/apiKey
# ------------------------------------------------------------------
edit_single_capability() {
    local id="$1" cap="$2" type_="$3"
    local cap_key="targets.$cap"
    local cur_model cur_base cur_key
    cur_model=$(json_get "$cap_key.model" "$id")
    cur_base=$(json_get "$cap_key.baseUrl" "$id")
    cur_key=$(json_get "$cap_key.apiKey" "$id")

    while true; do
        local sub_menu=""
        local model_label="${cur_model:-$(gray '(inherit from chat)')}"
        [[ -n "$cur_model" && "$cur_model" != "null" ]] && model_label="$(green "$cur_model")" || model_label="$(gray '(inherit from chat)')"

        local base_label="${cur_base:-$(gray '(inherit from chat)')}"
        [[ -n "$cur_base" && "$cur_base" != "null" ]] && base_label="$(green "$cur_base")" || base_label="$(gray '(inherit from chat)')"

        local key_label
        if [[ -n "$cur_key" && "$cur_key" != "null" ]]; then
            key_label="$(green "${cur_key:0:12}…")"
        else
            key_label="$(gray '(inherit from chat)')"
        fi

        sub_menu+="📦 Model: $model_label"$'\n'
        sub_menu+="🔗 Base URL: $base_label"$'\n'
        sub_menu+="🔑 API Key: $key_label"$'\n'

        if [[ "$cap" != "chat" ]]; then
            sub_menu+="$(dim "─────────────")"$'\n'
            sub_menu+="🗑️  Remove custom config (inherit from chat)"$'\n'
        fi
        sub_menu+="$(dim "─────────────")"$'\n'
        sub_menu+="↩️  Back"

        local choice
        choice=$(echo "$sub_menu" | fzf \
            --prompt="${CAP_LABEL[$cap]} > " \
            --header="Editing ${CAP_LABEL[$cap]} — Provider #$id" \
            --no-preview \
            --height=12 \
            --ansi \
        ) || break

        if [[ "$choice" == "↩️  Back" || "$choice" == *"Back"* ]]; then
            break
        elif [[ "$choice" == "📦 Model:"* ]]; then
            local new_model
            input "Model" "$cur_model" new_model
            if [[ -z "$new_model" && "$cap" != "chat" ]]; then
                # Remove the capability from configJson
                remove_capability_from_config "$id" "$cap"
                status "Capability '$cap' removed — will inherit from chat"
            elif [[ -n "$new_model" ]]; then
                upsert_cap_field "$id" "$cap" "model" "$new_model"
                status "Model for $cap → $new_model"
            fi
        elif [[ "$choice" == "🔗 Base URL:"* ]]; then
            local new_base
            input "Base URL (empty to inherit)" "$cur_base" new_base
            if [[ -z "$new_base" ]]; then
                remove_cap_field "$id" "$cap" "baseUrl"
                status "Base URL for $cap cleared — will inherit"
            else
                upsert_cap_field "$id" "$cap" "baseUrl" "$new_base"
                status "Base URL for $cap → $new_base"
            fi
        elif [[ "$choice" == "🔑 API Key:"* ]]; then
            local new_key
            input "API Key (empty to inherit)" "" new_key 1
            if [[ -z "$new_key" ]]; then
                remove_cap_field "$id" "$cap" "apiKey"
                status "API Key for $cap cleared — will inherit"
            else
                upsert_cap_field "$id" "$cap" "apiKey" "$new_key"
                status "API Key for $cap updated"
            fi
        elif [[ "$choice" == "🗑️  Remove custom config"* ]]; then
            remove_capability_from_config "$id" "$cap"
            status "Removed custom config for $cap"
            break
        fi
    done
}

# ------------------------------------------------------------------
# ConfigJson manipulation
# ------------------------------------------------------------------
upsert_cap_field() {
    local id="$1" cap="$2" field="$3" value="$4"
    local cur_config new_config
    cur_config=$(sql "SELECT configJson FROM ai_provider_instances WHERE id=$id")
    # Ensure targets.$cap exists, then set the field
    new_config=$(echo "$cur_config" | jq --arg cap "$cap" --arg f "$field" --arg v "$value" \
        '.targets[$cap] = (.targets[$cap] // {}) | .targets[$cap][$f] = $v')
    sql "UPDATE ai_provider_instances SET configJson='$(s_escape "$new_config")', updatedAt='$(now)' WHERE id=$id"
}

remove_cap_field() {
    local id="$1" cap="$2" field="$3"
    local cur_config new_config
    cur_config=$(sql "SELECT configJson FROM ai_provider_instances WHERE id=$id")
    new_config=$(echo "$cur_config" | jq --arg cap "$cap" --arg f "$field" \
        'if .targets[$cap] then del(.targets[$cap][$f]) else . end')
    # Remove the capability entirely if it's now empty
    new_config=$(echo "$new_config" | jq --arg cap "$cap" \
        'if .targets[$cap] and (.targets[$cap] | length) == 0 then del(.targets[$cap]) else . end')
    sql "UPDATE ai_provider_instances SET configJson='$(s_escape "$new_config")', updatedAt='$(now)' WHERE id=$id"
}

remove_capability_from_config() {
    local id="$1" cap="$2"
    [[ "$cap" == "chat" ]] && { error_msg "Cannot remove chat capability"; return; }
    local cur_config new_config
    cur_config=$(sql "SELECT configJson FROM ai_provider_instances WHERE id=$id")
    new_config=$(echo "$cur_config" | jq --arg cap "$cap" 'del(.targets[$cap])')
    sql "UPDATE ai_provider_instances SET configJson='$(s_escape "$new_config")', updatedAt='$(now)' WHERE id=$id"
}

# ------------------------------------------------------------------
# Manage tiers
# ------------------------------------------------------------------
edit_tiers() {
    local id="$1"
    local tier_list=""
    for t in "${TIERS[@]}"; do
        local mark=" "
        if sql "SELECT 1 FROM ai_provider_instance_tiers WHERE providerInstanceId=$id AND tier='$t'" 2>/dev/null | grep -q 1; then
            mark="✓"
        else
            mark="✗"
        fi
        tier_list+="  [$mark]  $t"$'\n'
    done

    # Show current and toggle
    while true; do
        local selected
        # Re-read current tiers
        tier_list=""
        for t in "${TIERS[@]}"; do
            local mark
            if sql "SELECT 1 FROM ai_provider_instance_tiers WHERE providerInstanceId=$id AND tier='$t'" 2>/dev/null | grep -q 1; then
                mark="✅"
            else
                mark="⬜"
            fi
            tier_list+="$mark $t"$'\n'
        done
        tier_list+="↩️  Done"

        local choice
        choice=$(echo "$tier_list" | fzf \
            --prompt="Tier > " \
            --header="Tiers for provider #$id — select to toggle, Done to finish" \
            --no-preview \
            --height=8 \
            --ansi \
        ) || break

        if [[ "$choice" == "↩️  Done" || "$choice" == *"Done"* ]]; then
            break
        fi

        # Toggle the selected tier
        local tier="${choice#* }"  # remove mark prefix
        tier="${tier%% *}"
        if sql "SELECT 1 FROM ai_provider_instance_tiers WHERE providerInstanceId=$id AND tier='$tier'" 2>/dev/null | grep -q 1; then
            sql "DELETE FROM ai_provider_instance_tiers WHERE providerInstanceId=$id AND tier='$tier'"
            status "Removed tier: $tier"
        else
            sql "INSERT OR IGNORE INTO ai_provider_instance_tiers (providerInstanceId, tier) VALUES ($id, '$tier')"
            status "Added tier: $tier"
        fi
    done
}

# ------------------------------------------------------------------
# =====================  CREATE PROVIDER  ==========================
# ------------------------------------------------------------------
create_provider() {
    clear
    echo ""
    echo "  $(bold '═══ Create New AI Provider ═══')"
    echo ""

    # Step 1: Type
    echo "  $(bold '1) Select provider type:')"
    echo ""
    local type_list=""
    for t in "${PROVIDER_TYPES[@]}"; do
        type_list+="$t"$'\n'
    done
    local provider_type
    provider_type=$(echo "$type_list" | fzf \
        --prompt="Type > " \
        --no-preview \
        --height=6 \
    ) || { echo "  Cancelled."; sleep 1; return; }
    echo "  → $provider_type"

    # Step 2: Display name
    echo ""
    local display_name
    input "Display name" "$provider_type" display_name
    display_name="${display_name:-$provider_type}"

    # Step 3: Chat model
    echo ""
    local model
    input "Chat model" "" model
    [[ -z "$model" ]] && { error_msg "Model is required"; return; }

    # Step 4: Base URL (optional)
    echo ""
    local base_url
    input "Base URL (optional)" "" base_url

    # Step 5: API Key (optional)
    echo ""
    local api_key
    input "API Key (optional)" "" api_key 1

    # Build configJson
    local config_json
    config_json=$(jq -n \
        --arg model "$model" \
        --arg baseUrl "$base_url" \
        --arg apiKey "$api_key" \
        '{targets: {chat: {model: $model}}} |
         if $baseUrl != "" then .targets.chat.baseUrl = $baseUrl else . end |
         if $apiKey != "" then .targets.chat.apiKey = $apiKey else . end')

    # Sort order: max + 1
    local max_sort
    max_sort=$(sql "SELECT COALESCE(MAX(sortOrder), 0) FROM ai_provider_instances")
    local new_sort=$((max_sort + 1))
    local ts=$(now)

    local new_id
    new_id=$(sql "
        INSERT INTO ai_provider_instances
            (providerType, displayName, enabled, sortOrder, isDefault, configJson, createdAt, updatedAt)
        VALUES ('$provider_type', '$(s_escape "$display_name")', 1, $new_sort, 0, '$(s_escape "$config_json")', '$ts', '$ts');
        SELECT last_insert_rowid();
    ")

    # Tiers: multi-select with fzf
    echo ""
    echo "  $(bold '6) Select tiers (tab=select, enter=confirm):')"
    echo ""
    local tier_select=""
    for t in "${TIERS[@]}"; do
        tier_select+="$t"$'\n'
    done
    local selected
    selected=$(echo "$tier_select" | fzf --multi --prompt="Tiers > " --no-preview --height=6) || true

    if [[ -n "$selected" ]]; then
        while IFS= read -r tier; do
            [[ -z "$tier" ]] && continue
            sql "INSERT OR IGNORE INTO ai_provider_instance_tiers (providerInstanceId, tier) VALUES ($new_id, '$tier')"
        done <<< "$selected"
    fi

    status "Created provider #$new_id — $(green "$display_name") ($provider_type)"
}

# ------------------------------------------------------------------
# =====================  DELETE PROVIDER  ==========================
# ------------------------------------------------------------------
delete_provider() {
    local id="$1"
    local name type_
    name=$(sql "SELECT displayName FROM ai_provider_instances WHERE id=$id")
    type_=$(sql "SELECT providerType FROM ai_provider_instances WHERE id=$id")

    clear
    echo ""
    echo "  $(red '═══ DELETE PROVIDER ═══')"
    echo ""
    echo "  ID:   $id"
    echo "  Type: $type_"
    echo "  Name: $name"
    echo ""
    echo "  $(red 'This action CANNOT be undone.')"
    echo ""
    echo -n "  Type $(red 'yes') to confirm delete, anything else to cancel: "
    read -r ans
    if [[ "$ans" == "yes" ]]; then
        sql "DELETE FROM ai_provider_instance_tiers WHERE providerInstanceId=$id"
        sql "DELETE FROM ai_provider_instances WHERE id=$id"
        status "Deleted provider #$id"
    else
        status "Deletion cancelled"
    fi
}

# ------------------------------------------------------------------
# Preview mode dispatch (called via fzf --preview)
# ------------------------------------------------------------------
if [[ "${1:-}" == "--preview" ]]; then
    preview_provider_raw "${2:-}"
    exit 0
fi

# ------------------------------------------------------------------
# =====================  MAIN  ===============================
# ------------------------------------------------------------------
main() {
    clear
    echo ""
    echo "  $(bold 'AI Provider Admin TUI')"
    echo "  Database: $DB"
    echo ""
    echo "  $(dim 'enter/→ = edit  |  ctrl-d = delete  |  ctrl-n = create  |  esc = quit')"
    echo ""

    while true; do
        local result key choice id

        result=$(list_providers_fzf | fzf \
            --prompt="Providers > " \
            --preview="bash '$SELF' --preview {}" \
            --preview-window="right:52%:wrap" \
            --expect=enter,right,ctrl-d,ctrl-n,esc \
            --header="enter/→ = edit  |  ctrl-d = delete  |  ctrl-n = create  |  esc = quit" \
            --header-first \
            --ansi \
        ) || break  # esc or ctrl-c

        key=$(head -1 <<< "$result")
        choice=$(sed -n '2p' <<< "$result")
        id="${choice%% *}"  # first space-separated token = ID

        case "$key" in
            "ctrl-d")
                [[ -z "$id" || ! "$id" =~ ^[0-9]+$ ]] && continue
                delete_provider "$id"
                ;;
            "ctrl-n")
                create_provider
                ;;
            "enter"|"right")
                [[ -z "$id" || ! "$id" =~ ^[0-9]+$ ]] && continue
                edit_provider "$id"
                ;;
            "esc")
                break
                ;;
        esac
    done

    clear
    echo ""
    echo "  👋 $(green 'Done.')"
    echo ""
}

main
