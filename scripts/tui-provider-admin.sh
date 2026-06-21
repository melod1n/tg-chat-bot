#!/usr/bin/env bash
# ==========================================================================
# tui-provider-admin.sh — POSIX-friendly TUI for managing AI provider instances
# Dependencies: bash, whiptail, sqlite3, jq
# Usage: ./scripts/tui-provider-admin.sh
# ==========================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
DB="$PROJECT_DIR/data/database.db"

if [[ ! -f "$DB" ]]; then
    echo "ERROR: Database not found at $DB" >&2
    exit 1
fi

# Check dependencies silently
for dep in whiptail sqlite3 jq; do
    command -v "$dep" >/dev/null 2>&1 || { echo "ERROR: $dep is required but not found." >&2; exit 1; }
done

# ------------------------------------------------------------------
# Helpers
# ------------------------------------------------------------------
PROVIDER_TYPES=("OLLAMA" "MISTRAL" "OPENAI" "OPENAI_COMPATIBLE")
TIERS=("creator" "admin" "user")

sql() { sqlite3 -separator $'\t' "$DB" "$@"; }
now() { date -u +"%Y-%m-%dT%H:%M:%S.000Z"; }

safe_msgbox() {
    whiptail --title "$1" --msgbox "$2" 12 60 2>/dev/null || true
}

# ------------------------------------------------------------------
# Provider list as whiptail menu items
# Returns: tab-separated id|type|enabled|displayName|sortOrder|isDefault|legacyKey|model
# ------------------------------------------------------------------
list_providers() {
    # Get all provider instances with their chat model extracted from configJson
    sql "
        SELECT 
            p.id || '|' || 
            p.providerType || '|' ||
            CASE p.enabled WHEN 1 THEN '✅' ELSE '❌' END || '|' ||
            p.displayName || '|' ||
            p.sortOrder || '|' ||
            CASE p.isDefault WHEN 1 THEN '⭐' ELSE ' ' END || '|' ||
            COALESCE(p.legacyKey, '') || '|' ||
            COALESCE(
                json_extract(p.configJson, '$.targets.chat.model'),
                '—'
            )
        FROM ai_provider_instances p
        ORDER BY p.sortOrder, p.id
    " 2>/dev/null
}

# ------------------------------------------------------------------
# Get full detail of a provider
# ------------------------------------------------------------------
get_provider_detail() {
    local id="$1"
    local detail
    detail=$(sql "
        SELECT 
            'ID: ' || p.id || '\n' ||
            'Type: ' || p.providerType || '\n' ||
            'Display: ' || p.displayName || '\n' ||
            'Enabled: ' || CASE p.enabled WHEN 1 THEN 'Yes' ELSE 'No' END || '\n' ||
            'Sort order: ' || p.sortOrder || '\n' ||
            'Default: ' || CASE p.isDefault WHEN 1 THEN 'Yes' ELSE 'No' END || '\n' ||
            'Legacy key: ' || COALESCE(p.legacyKey, '(none)') || '\n' ||
            'Model: ' || COALESCE(json_extract(p.configJson, '$.targets.chat.model'), '(not set)') || '\n' ||
            'Base URL: ' || COALESCE(json_extract(p.configJson, '$.targets.chat.baseUrl'), '(not set)') || '\n' ||
            'API Key: ' || CASE 
                WHEN json_extract(p.configJson, '$.targets.chat.apiKey') IS NOT NULL 
                THEN substr(COALESCE(json_extract(p.configJson, '$.targets.chat.apiKey'), ''), 1, 12) || '...' 
                ELSE '(not set)' 
            END || '\n' ||
            'Tiers: ' || COALESCE(
                (SELECT group_concat(t.tier, ', ') 
                 FROM ai_provider_instance_tiers t 
                 WHERE t.providerInstanceId = p.id),
                '(none)'
            ) || '\n' ||
            'Created: ' || p.createdAt || '\n' ||
            'Updated: ' || p.updatedAt
        FROM ai_provider_instances p
        WHERE p.id = $id
    " 2>/dev/null)
    echo "$detail"
}

# ------------------------------------------------------------------
# Get single field value
# ------------------------------------------------------------------
get_field() {
    local id="$1" field="$2"
    sql "SELECT $field FROM ai_provider_instances WHERE id = $id"
}

# ------------------------------------------------------------------
# Get configJson chat field
# ------------------------------------------------------------------
get_chat_config() {
    local id="$1" field="$2"
    sql "SELECT json_extract(configJson, '$.targets.chat.$field') FROM ai_provider_instances WHERE id = $id"
}

# ------------------------------------------------------------------
# Display: View all providers / detail
# ------------------------------------------------------------------
action_view() {
    local rows=()
    while IFS='|' read -r info; do
        [[ -z "$info" ]] && continue
        local id="${info%%|*}"; local rest="${info#*|}"
        local type="${rest%%|*}"; rest="${rest#*|}"
        local enabled="${rest%%|*}"; rest="${rest#*|}"
        local name="${rest%%|*}"; rest="${rest#*|}"
        local model="${rest##*|}"
        # tag: "$enabled $type | $name | $model"
        rows+=("$id" "  $enabled $type | $name | $model")
    done < <(list_providers)

    if [[ ${#rows[@]} -eq 0 ]]; then
        safe_msgbox "Providers" "No provider instances found."
        return
    fi

    local selected
    selected=$(whiptail --title "AI Provider Instances" \
        --menu "Select a provider for details, or Cancel to go back." \
        20 80 10 "${rows[@]}" 2>&1 >/dev/tty) || return

    local detail
    detail=$(get_provider_detail "$selected")
    whiptail --title "Provider #$selected" --msgbox "$detail" 22 70 2>/dev/null || true
}

# ------------------------------------------------------------------
# Create provider
# ------------------------------------------------------------------
action_create() {
    # Step 1: Select provider type
    local type_options=()
    for t in "${PROVIDER_TYPES[@]}"; do
        type_options+=("$t" "" "OFF")
    done
    # Default to OPENAI_COMPATIBLE selected
    local type_idx=3  # OPENAI_COMPATIBLE is index 3 in the array (0-based)
    type_options[$((type_idx * 3 + 2))]="ON"

    local provider_type
    provider_type=$(whiptail --title "Create Provider — Step 1/4" \
        --radiolist "Select provider type:" 14 50 5 "${type_options[@]}" \
        2>&1 >/dev/tty) || { safe_msgbox "Cancelled" "Provider creation cancelled."; return; }

    # Step 2: Display name
    local display_name
    display_name=$(whiptail --title "Create Provider — Step 2/4" \
        --inputbox "Enter display name:" 8 60 "$provider_type" \
        2>&1 >/dev/tty) || { safe_msgbox "Cancelled" "Provider creation cancelled."; return; }
    display_name="${display_name:-$provider_type}"

    # Step 3: Chat model
    local model
    model=$(whiptail --title "Create Provider — Step 3/4" \
        --inputbox "Enter chat model:" 8 60 "" \
        2>&1 >/dev/tty) || { safe_msgbox "Cancelled" "Provider creation cancelled."; return; }

    # Step 4: Base URL / API Key (optional)
    local base_url
    base_url=$(whiptail --title "Create Provider — Step 4/4 (optional)" \
        --inputbox "Enter base URL (or leave empty):" 8 60 "" \
        2>&1 >/dev/tty) || true

    local api_key
    api_key=$(whiptail --title "Create Provider — API Key (optional)" \
        --passwordbox "Enter API key (or leave empty):" 8 60 \
        2>&1 >/dev/tty) || true

    # Build configJson
    local config_json
    config_json=$(jq -n \
        --arg model "$model" \
        --arg baseUrl "$base_url" \
        --arg apiKey "$api_key" \
        '{targets: {chat: {model: $model}}} |
         if $baseUrl != "" then .targets.chat.baseUrl = $baseUrl else . end |
         if $apiKey != "" then .targets.chat.apiKey = $apiKey else . end')

    # Determine sortOrder: max + 1
    local max_sort
    max_sort=$(sql "SELECT COALESCE(MAX(sortOrder), 0) FROM ai_provider_instances")
    local new_sort=$((max_sort + 1))

    local ts
    ts=$(now)

    # Insert
    local new_id
    new_id=$(sql "
        INSERT INTO ai_provider_instances 
            (providerType, displayName, enabled, sortOrder, isDefault, configJson, createdAt, updatedAt)
        VALUES ('$provider_type', '$(sql_escape "$display_name")', 1, $new_sort, 0, '$(sql_escape "$config_json")', '$ts', '$ts');
        SELECT last_insert_rowid();
    ")

    # Tiers: show multi-select
    local tier_options=()
    for t in "${TIERS[@]}"; do
        tier_options+=("$t" "" "ON")  # default all ON
    done
    local selected_tiers
    selected_tiers=$(whiptail --title "Create Provider — Tiers" \
        --checklist "Select user tiers that can access this provider:" 14 50 4 "${tier_options[@]}" \
        2>&1 >/dev/tty) || true

    if [[ -n "$selected_tiers" ]]; then
        for tier in $selected_tiers; do
            # whiptail returns quoted strings, strip quotes
            tier="${tier//\"/}"
            sql "INSERT OR IGNORE INTO ai_provider_instance_tiers (providerInstanceId, tier) VALUES ($new_id, '$tier')"
        done
    fi

    safe_msgbox "Created" "Provider #$new_id ($display_name) created successfully."
    echo "CREATED: id=$new_id type=$provider_type name=$display_name model=$model"
}

# ------------------------------------------------------------------
# SQL escape helper
# ------------------------------------------------------------------
sql_escape() { local s="${1//\'/\'\'}"; echo "$s"; }

# ------------------------------------------------------------------
# Edit provider
# ------------------------------------------------------------------
action_edit() {
    local rows=()
    while IFS='|' read -r info; do
        [[ -z "$info" ]] && continue
        local id="${info%%|*}"; local rest="${info#*|}"
        local type="${rest%%|*}"; rest="${rest#*|}"
        local enabled="${rest%%|*}"; rest="${rest#*|}"
        local name="${rest%%|*}"
        rows+=("$id" "$enabled $type — $name")
    done < <(list_providers)

    if [[ ${#rows[@]} -eq 0 ]]; then
        safe_msgbox "Edit" "No providers to edit."
        return
    fi

    local selected
    selected=$(whiptail --title "Edit Provider — Select" \
        --menu "Select provider to edit:" 20 80 10 "${rows[@]}" \
        2>&1 >/dev/tty) || return

    # Edit sub-menu for the selected provider
    while true; do
        local detail_summary
        detail_summary=$(get_provider_detail "$selected")
        
        local choice
        choice=$(whiptail --title "Edit Provider #$selected" \
            --menu "$detail_summary\n\nChoose field to edit:" \
            24 75 11 \
            "displayName" "Display name" \
            "enabled" "Toggle enabled/disabled" \
            "sortOrder" "Sort order" \
            "isDefault" "Toggle default flag" \
            "legacyKey" "Legacy key" \
            "model" "Chat model (configJson)" \
            "baseUrl" "Chat base URL (configJson)" \
            "apiKey" "Chat API key (configJson)" \
            "tiers" "Manage access tiers" \
            "BACK" "Return to main menu" \
            2>&1 >/dev/tty) || return

        case "$choice" in
            displayName)
                local cur_val new_val
                cur_val=$(get_field "$selected" "displayName")
                new_val=$(whiptail --title "Edit Display Name" \
                    --inputbox "Display name:" 8 60 "$cur_val" \
                    2>&1 >/dev/tty) || continue
                new_val="${new_val:-$cur_val}"
                sql "UPDATE ai_provider_instances SET displayName='$(sql_escape "$new_val")', updatedAt='$(now)' WHERE id=$selected"
                safe_msgbox "Updated" "Display name set to: $new_val"
                ;;
            enabled)
                local cur_enabled new_enabled new_enabled_int
                cur_enabled=$(get_field "$selected" "enabled")
                if [[ "$cur_enabled" == "1" ]]; then
                    whiptail --title "Disable Provider" --yesno "Disable this provider?" 8 60 2>/dev/null && new_enabled_int=0 || continue
                    new_enabled="Disabled"
                else
                    whiptail --title "Enable Provider" --yesno "Enable this provider?" 8 60 2>/dev/null && new_enabled_int=1 || continue
                    new_enabled="Enabled"
                fi
                sql "UPDATE ai_provider_instances SET enabled=$new_enabled_int, updatedAt='$(now)' WHERE id=$selected"
                safe_msgbox "Updated" "Provider enabled: $new_enabled"
                ;;
            sortOrder)
                local cur_sort new_sort
                cur_sort=$(get_field "$selected" "sortOrder")
                new_sort=$(whiptail --title "Edit Sort Order" \
                    --inputbox "Sort order (number):" 8 60 "$cur_sort" \
                    2>&1 >/dev/tty) || continue
                new_sort="${new_sort:-$cur_sort}"
                if [[ ! "$new_sort" =~ ^[0-9]+$ ]]; then
                    safe_msgbox "Error" "Sort order must be a number."
                    continue
                fi
                sql "UPDATE ai_provider_instances SET sortOrder=$new_sort, updatedAt='$(now)' WHERE id=$selected"
                safe_msgbox "Updated" "Sort order set to: $new_sort"
                ;;
            isDefault)
                if whiptail --title "Set as Default" --yesno "Set this provider as default?\n(Other defaults will be cleared.)" 10 60 2>/dev/null; then
                    sql "UPDATE ai_provider_instances SET isDefault=0; UPDATE ai_provider_instances SET isDefault=1, updatedAt='$(now)' WHERE id=$selected"
                    safe_msgbox "Updated" "Provider set as default."
                fi
                ;;
            legacyKey)
                local cur_legacy new_legacy
                cur_legacy=$(get_field "$selected" "legacyKey" 2>/dev/null || echo "")
                new_legacy=$(whiptail --title "Edit Legacy Key" \
                    --inputbox "Legacy key (or empty to clear):" 8 60 "$cur_legacy" \
                    2>&1 >/dev/tty) || continue
                if [[ -z "$new_legacy" ]]; then
                    sql "UPDATE ai_provider_instances SET legacyKey=NULL, updatedAt='$(now)' WHERE id=$selected"
                else
                    sql "UPDATE ai_provider_instances SET legacyKey='$(sql_escape "$new_legacy")', updatedAt='$(now)' WHERE id=$selected"
                fi
                safe_msgbox "Updated" "Legacy key updated."
                ;;
            model)
                local cur_model new_model
                cur_model=$(get_chat_config "$selected" "model" 2>/dev/null || echo "")
                new_model=$(whiptail --title "Edit Chat Model" \
                    --inputbox "Chat model:" 8 60 "$cur_model" \
                    2>&1 >/dev/tty) || continue
                edit_configJson "$selected" "model" "$new_model"
                ;;
            baseUrl)
                local cur_base new_base
                cur_base=$(get_chat_config "$selected" "baseUrl" 2>/dev/null || echo "")
                new_base=$(whiptail --title "Edit Chat Base URL" \
                    --inputbox "Base URL (or empty to clear):" 8 60 "$cur_base" \
                    2>&1 >/dev/tty) || continue
                edit_configJson "$selected" "baseUrl" "$new_base"
                ;;
            apiKey)
                local cur_key_redacted
                cur_key_redacted=$(get_chat_config "$selected" "apiKey" 2>/dev/null || echo "")
                [[ -n "$cur_key_redacted" ]] && cur_key_redacted="(current: ${cur_key_redacted:0:8}...)"
                local new_key
                new_key=$(whiptail --title "Edit Chat API Key" \
                    --passwordbox "API key $cur_key_redacted\n(leave empty to clear):" 10 60 \
                    2>&1 >/dev/tty) || continue
                edit_configJson "$selected" "apiKey" "$new_key"
                ;;
            tiers)
                action_edit_tiers "$selected"
                ;;
            BACK) break ;;
        esac
    done
}

# ------------------------------------------------------------------
# Edit configJson for a specific chat field
# ------------------------------------------------------------------
edit_configJson() {
    local id="$1" field="$2" value="$3"
    local current_config new_config
    current_config=$(sql "SELECT configJson FROM ai_provider_instances WHERE id = $id")
    
    if [[ -z "$value" ]]; then
        # Remove the field
        new_config=$(echo "$current_config" | jq --arg f "$field" 'del(.targets.chat[$f])')
    else
        new_config=$(echo "$current_config" | jq --arg f "$field" --arg v "$value" '.targets.chat[$f] = $v')
    fi
    
    sql "UPDATE ai_provider_instances SET configJson='$(sql_escape "$new_config")', updatedAt='$(now)' WHERE id = $id"
    safe_msgbox "Updated" "configJson.$field updated."
}

# ------------------------------------------------------------------
# Edit tiers
# ------------------------------------------------------------------
action_edit_tiers() {
    local id="$1"
    local tier_options=()
    for t in "${TIERS[@]}"; do
        local is_on="OFF"
        if sql "SELECT 1 FROM ai_provider_instance_tiers WHERE providerInstanceId=$id AND tier='$t'" 2>/dev/null | grep -q 1; then
            is_on="ON"
        fi
        tier_options+=("$t" "" "$is_on")
    done

    local selected_tiers
    selected_tiers=$(whiptail --title "Edit Tiers for Provider #$id" \
        --checklist "Select user tiers that can access this provider:" 14 50 4 "${tier_options[@]}" \
        2>&1 >/dev/tty) || return

    # Clear existing, re-insert selected
    sql "DELETE FROM ai_provider_instance_tiers WHERE providerInstanceId=$id"
    if [[ -n "$selected_tiers" ]]; then
        for tier in $selected_tiers; do
            tier="${tier//\"/}"
            sql "INSERT OR IGNORE INTO ai_provider_instance_tiers (providerInstanceId, tier) VALUES ($id, '$tier')"
        done
    fi
    safe_msgbox "Updated" "Tiers updated."
}

# ------------------------------------------------------------------
# Delete provider
# ------------------------------------------------------------------
action_delete() {
    local rows=()
    while IFS='|' read -r info; do
        [[ -z "$info" ]] && continue
        local id="${info%%|*}"; local rest="${info#*|}"
        local type="${rest%%|*}"; rest="${rest#*|}"
        local enabled="${rest%%|*}"; rest="${rest#*|}"
        local name="${rest%%|*}"
        rows+=("$id" "$enabled $type — $name")
    done < <(list_providers)

    if [[ ${#rows[@]} -eq 0 ]]; then
        safe_msgbox "Delete" "No providers to delete."
        return
    fi

    local selected
    selected=$(whiptail --title "Delete Provider" \
        --menu "Select provider to DELETE:" 20 80 10 "${rows[@]}" \
        2>&1 >/dev/tty) || return

    local detail
    detail=$(get_provider_detail "$selected")

    if whiptail --title "⚠️  CONFIRM DELETE" --yesno "$detail\n\nAre you SURE you want to DELETE this provider?\nThis CANNOT be undone." 22 75 2>/dev/null; then
        sql "DELETE FROM ai_provider_instance_tiers WHERE providerInstanceId=$selected"
        sql "DELETE FROM ai_provider_instances WHERE id=$selected"
        safe_msgbox "Deleted" "Provider #$selected deleted."
    else
        safe_msgbox "Cancelled" "Deletion cancelled."
    fi
}

# ------------------------------------------------------------------
# Main menu
# ------------------------------------------------------------------
main_menu() {
    while true; do
        local choice
        choice=$(whiptail --title "AI Provider Admin TUI" \
            --menu "Manage AI provider instances.\nDatabase: $DB" \
            16 70 6 \
            "view"  "📋 List all providers" \
            "create" "➕ Create new provider" \
            "edit"   "✏️  Edit a provider" \
            "delete" "🗑️  Delete a provider" \
            "exit"   "🚪 Exit" \
            2>&1 >/dev/tty) || break

        case "$choice" in
            view)   action_view ;;
            create) action_create ;;
            edit)   action_edit ;;
            delete) action_delete ;;
            exit)   break ;;
        esac
    done
}

main_menu

echo ""
echo "👋 Done."
