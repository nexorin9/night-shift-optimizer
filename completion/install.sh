#!/bin/bash

# night-shift 自动补全安装脚本
# 支持 bash 和 zsh

set -e

CLI_NAME="night-shift"
INSTALL_DIR="${HOME}/.${CLI_NAME}"
COMPLETION_DIR="${INSTALL_DIR}/completion"

echo "========================================"
echo "  ${CLI_NAME} 自动补全安装脚本"
echo "========================================"
echo ""

# 检测 Shell
detect_shell() {
    if [[ -n "${ZSH_VERSION}" ]]; then
        echo "zsh"
    elif [[ -n "${BASH_VERSION}" ]]; then
        echo "bash"
    else
        echo "bash"  # 默认使用 bash
    fi
}

SHELL_TYPE=$(detect_shell)
echo "检测到 Shell: ${SHELL_TYPE}"

# 创建安装目录
mkdir -p "${COMPLETION_DIR}"

# 安装 Bash 补全
install_bash_completion() {
    echo ""
    echo "[1/2] 安装 Bash 补全..."

    # 尝试多种安装位置
    local installed=false

    # 用户级安装
    local bash_completion="${HOME}/.bash_completion.d"
    if [[ -d "${HOME}" ]] && [[ -w "${HOME}" ]]; then
        mkdir -p "${bash_completion}"
        cat > "${bash_completion}/${CLI_NAME}" << 'BASH_COMPLETION'
#!/bin/bash
# night-shift bash completion

_night_shift_completion()
{
    local cur words cword
    _init_completion || return

    local commands="optimize solutions satisfaction serve health config"
    local global_opts="--verbose --api-url"
    local optimize_opts="-i --input -d --days -p --pop-size -g --generations -o --output --no-mock"
    local solutions_opts="-f --format -s --solution-id"
    local satisfaction_opts="-d --dept -f --format -o --output"
    local serve_opts="-p --port --python-only --node-only"
    local config_opts="show set get reset"

    if [[ $cword -eq 1 ]]; then
        COMPREPLY=( $(compgen -W "$commands" -- "$cur") )
    elif [[ $cword -eq 2 ]]; then
        case "${words[1]}" in
            optimize)
                COMPREPLY=( $(compgen -W "$optimize_opts $global_opts" -- "$cur") )
                ;;
            solutions)
                COMPREPLY=( $(compgen -W "$solutions_opts $global_opts" -- "$cur") )
                ;;
            satisfaction)
                COMPREPLY=( $(compgen -W "$satisfaction_opts $global_opts" -- "$cur") )
                ;;
            serve)
                COMPREPLY=( $(compgen -W "$serve_opts $global_opts" -- "$cur") )
                ;;
            config)
                COMPREPLY=( $(compgen -W "$config_opts" -- "$cur") )
                ;;
            *)
                COMPREPLY=( $(compgen -W "$global_opts" -- "$cur") )
                ;;
        esac
    else
        COMPREPLY=( $(compgen -W "$global_opts" -- "$cur") )
    fi
}

complete -F _night_shift_completion night-shift
BASH_COMPLETION
        chmod +x "${bash_completion}/${CLI_NAME}"
        echo "  ✓ 安装到 ${bash_completion}/${CLI_NAME}"

        # 添加到 .bashrc
        local bashrc="${HOME}/.bashrc"
        if [[ -f "${bashrc}" ]]; then
            if ! grep -q "night-shift" "${bashrc}" 2>/dev/null; then
                echo "" >> "${bashrc}"
                echo "# night-shift CLI 自动补全" >> "${bashrc}"
                echo "for f in \${HOME}/.bash_completion.d/*; do source \"\$f\"; done 2>/dev/null || true" >> "${bashrc}"
            fi
        fi

        installed=true
    fi

    # 系统级安装（需要 sudo）
    if [[ -d "/etc/bash_completion.d" ]] && [[ ! -w "/etc/bash_completion.d" ]]; then
        echo "  ⚠ 需要 sudo 权限安装系统级补全..."
        sudo tee "/etc/bash_completion.d/${CLI_NAME}" > /dev/null << 'BASH_COMPLETION'
#!/bin/bash
# night-shift bash completion

_night_shift_completion()
{
    local cur words cword
    _init_completion || return

    local commands="optimize solutions satisfaction serve health config"
    local global_opts="--verbose --api-url"
    local optimize_opts="-i --input -d --days -p --pop-size -g --generations -o --output --no-mock"
    local solutions_opts="-f --format -s --solution-id"
    local satisfaction_opts="-d --dept -f --format -o --output"
    local serve_opts="-p --port --python-only --node-only"
    local config_opts="show set get reset"

    if [[ $cword -eq 1 ]]; then
        COMPREPLY=( $(compgen -W "$commands" -- "$cur") )
    elif [[ $cword -eq 2 ]]; then
        case "${words[1]}" in
            optimize)
                COMPREPLY=( $(compgen -W "$optimize_opts $global_opts" -- "$cur") )
                ;;
            solutions)
                COMPREPLY=( $(compgen -W "$solutions_opts $global_opts" -- "$cur") )
                ;;
            satisfaction)
                COMPREPLY=( $(compgen -W "$satisfaction_opts $global_opts" -- "$cur") )
                ;;
            serve)
                COMPREPLY=( $(compgen -W "$serve_opts $global_opts" -- "$cur") )
                ;;
            config)
                COMPREPLY=( $(compgen -W "$config_opts" -- "$cur") )
                ;;
            *)
                COMPREPLY=( $(compgen -W "$global_opts" -- "$cur") )
                ;;
        esac
    else
        COMPREPLY=( $(compgen -W "$global_opts" -- "$cur") )
    fi
}

complete -F _night_shift_completion night-shift
BASH_COMPLETION
        sudo chmod +x "/etc/bash_completion.d/${CLI_NAME}"
        echo "  ✓ 安装到 /etc/bash_completion.d/${CLI_NAME}"
        installed=true
    fi

    if [[ "$installed" == "true" ]]; then
        return 0
    else
        echo "  ✗ 无法安装 Bash 补全"
        return 1
    fi
}

# 安装 Zsh 补全
install_zsh_completion() {
    echo ""
    echo "[2/2] 安装 Zsh 补全..."

    local zsh_completion_dir="${HOME}/.local/share/zsh/site-functions"
    mkdir -p "${zsh_completion_dir}"

    cat > "${zsh_completion_dir}/_${CLI_NAME}" << 'ZSH_COMPLETION'
#compdef night-shift

_night_shift()
{
    local -a commands
    commands=(
        'optimize:运行排班优化，生成帕累托最优解'
        'solutions:获取并展示帕累托最优解列表'
        'satisfaction:展示科室和护士满意度报告'
        'serve:启动本地API服务器'
        'health:检查API服务健康状态'
        'config:配置管理'
    )

    _arguments -C \
        '(-v --verbose)'{-v,--verbose}'[输出详细日志]' \
        '(--api-url)--api-url[API服务器地址]' \
        '*::subcommand:_describe command commands'
}

_night_shift "$@"
ZSH_COMPLETION
    chmod +x "${zsh_completion_dir}/_${CLI_NAME}"
    echo "  ✓ 安装到 ${zsh_completion_dir}/_${CLI_NAME}"

    # 提示用户添加到 .zshrc
    local zshrc="${HOME}/.zshrc"
    if [[ -f "${zshrc}" ]]; then
        if ! grep -q "autoload -U compinit" "${zshrc}" 2>/dev/null; then
            echo ""
            echo "提示: 请确保 .zshrc 中包含:"
            echo "  autoload -U compinit && compinit"
        fi
    fi

    return 0
}

# 主安装逻辑
main() {
    case "${SHELL_TYPE}" in
        bash)
            install_bash_completion
            ;;
        zsh)
            install_bash_completion
            install_zsh_completion
            ;;
        *)
            echo "不支持的 Shell 类型: ${SHELL_TYPE}"
            exit 1
            ;;
    esac

    echo ""
    echo "========================================"
    echo "  安装完成！"
    echo "========================================"
    echo ""
    echo "请重新加载 Shell 配置:"
    echo "  Bash: source ~/.bashrc"
    echo "  Zsh:  source ~/.zshrc"
    echo ""
    echo "或者直接运行:"
    echo "  source <(night-shift completion bash)"
    echo "  source <(night-shift completion zsh)"
    echo ""
}

main "$@"
