import { useState } from 'react'
import { Loader2, LogIn, LogOut, Plus } from 'lucide-react'
import { useAuth, generateInviteCode as generateInviteCodeService } from '@degenerates/auth'
import type { InviteCodeData } from '@degenerates/auth'
import styles from './index.module.scss'

interface LoginButtonProps {
  mode?: 'compact' | 'full'
  onLoginSuccess?: () => void
}

type AuthMode = 'login' | 'register'

const ACCOUNT_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/

function formatInviteCode(value: string): string {
  const compact = value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12)

  return compact.replace(/(.{4})/g, '$1-').replace(/-$/, '')
}

interface ScopedInviteState {
  ownerUserId: string | null
  invite: InviteCodeData | null
  error: string | null
  message: string | null
}

const EMPTY_INVITE_STATE: ScopedInviteState = {
  ownerUserId: null,
  invite: null,
  error: null,
  message: null,
}

function LoginButton({ mode = 'compact', onLoginSuccess }: LoginButtonProps) {
  const { isAuthenticated, user, isLoading, login, register, logout } = useAuth()
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [account, setAccount] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [inviteState, setInviteState] = useState<ScopedInviteState>(EMPTY_INVITE_STATE)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [generatingForUserId, setGeneratingForUserId] = useState<string | null>(null)

  const currentUserId = isAuthenticated ? (user?.id ?? null) : null
  const isCurrentInviteOwner = currentUserId !== null && inviteState.ownerUserId === currentUserId
  const generatedInvite = isCurrentInviteOwner ? inviteState.invite : null
  const inviteActionError = isCurrentInviteOwner ? inviteState.error : null
  const inviteActionMessage = isCurrentInviteOwner ? inviteState.message : null
  const isGeneratingInvite = generatingForUserId !== null && generatingForUserId === currentUserId

  const resetMessages = () => {
    setError(null)
  }

  const resetForm = () => {
    setAccount('')
    setUsername('')
    setPassword('')
    setConfirmPassword('')
    setInviteCode('')
  }

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    resetMessages()

    if (!account.trim() || !password.trim()) {
      setError('请输入账号和密码')
      return
    }

    setIsSubmitting(true)

    const result = await login(account.trim(), password)

    if (result.error) {
      setError(result.error)
      setIsSubmitting(false)
      return
    }

    resetForm()
    setIsSubmitting(false)
    onLoginSuccess?.()
  }

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    resetMessages()

    const normalizedAccount = account.trim().toLowerCase()
    const trimmedUsername = username.trim()

    if (
      !normalizedAccount ||
      !trimmedUsername ||
      !password.trim() ||
      !confirmPassword.trim() ||
      !inviteCode.trim()
    ) {
      setError('请完整填写注册信息')
      return
    }

    if (!ACCOUNT_RE.test(normalizedAccount)) {
      setError('账号需为 3-32 位，只能使用小写字母、数字、点、下划线或连字符')
      return
    }

    if (trimmedUsername.length > 100) {
      setError('用户名最多 100 个字符')
      return
    }

    if (password.length < 8) {
      setError('密码至少需要 8 位')
      return
    }

    if (password !== confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }

    setIsSubmitting(true)

    const result = await register({
      account: normalizedAccount,
      username: trimmedUsername,
      password,
      inviteCode,
    })

    if (result.error) {
      setError(result.error)
      setIsSubmitting(false)
      return
    }

    resetForm()
    setIsSubmitting(false)
    onLoginSuccess?.()
  }

  const handleModeChange = (nextMode: AuthMode) => {
    setAuthMode(nextMode)
    resetMessages()
  }

  const handleGenerateInviteCode = async () => {
    const targetUserId = currentUserId
    setInviteState((prev) => ({
      ownerUserId: targetUserId,
      invite: prev.ownerUserId === targetUserId ? prev.invite : null,
      error: null,
      message: null,
    }))
    setGeneratingForUserId(targetUserId)

    const result = await generateInviteCodeService()

    if (result.error) {
      setInviteState((prev) => ({
        ownerUserId: targetUserId,
        invite: prev.ownerUserId === targetUserId ? prev.invite : null,
        error: result.error,
        message: null,
      }))
      setGeneratingForUserId((prev) => (prev === targetUserId ? null : prev))
      return
    }

    setInviteState({
      ownerUserId: targetUserId,
      invite: result.inviteCode,
      error: null,
      message: result.inviteCode?.reused_existing
        ? '已返回你今天尚未使用的邀请码。'
        : '今日邀请码已生成。',
    })
    setGeneratingForUserId((prev) => (prev === targetUserId ? null : prev))
  }

  const handleCopyInviteCode = async () => {
    if (!generatedInvite?.code) {
      return
    }

    const targetUserId = currentUserId
    try {
      await navigator.clipboard.writeText(generatedInvite.code)
      setInviteState((prev) =>
        prev.ownerUserId === targetUserId
          ? { ...prev, error: null, message: '邀请码已复制到剪贴板。' }
          : prev
      )
    } catch (error) {
      console.error('[Auth] Failed to copy invite code:', error)
      setInviteState((prev) =>
        prev.ownerUserId === targetUserId ? { ...prev, error: '复制失败，请手动复制邀请码' } : prev
      )
    }
  }

  const handleLogout = async () => {
    setInviteState(EMPTY_INVITE_STATE)
    setGeneratingForUserId(null)
    await logout()
  }

  if (isLoading) {
    return (
      <div className={styles.loginContainer}>
        <button className={styles.loading} disabled>
          加载中...
        </button>
      </div>
    )
  }

  if (isAuthenticated && user) {
    if (mode === 'full') {
      return (
        <div className={styles.fullMode}>
          <div className={styles.userProfile}>
            <div className={styles.userInfoFull}>
              <div className={styles.usernameFull}>
                <LogIn size={18} />
                已登录：{user.username}
              </div>
              <p className={styles.helpText}>你可以在这里生成今天可用的邀请码，发给其他人注册。</p>
            </div>

            <div className={styles.invitePanel}>
              <div className={styles.inviteHeader}>
                <span className={styles.inviteTitle}>今日邀请码</span>
                {generatedInvite?.reused_existing && (
                  <span className={styles.inviteBadge}>今日已生成，重复返回</span>
                )}
              </div>

              {generatedInvite ? (
                <>
                  <div className={styles.inviteCodeValue}>{generatedInvite.code}</div>
                  <p className={styles.inviteMeta}>有效日期：{generatedInvite.generated_for_day}</p>
                </>
              ) : (
                <p className={styles.invitePlaceholder}>
                  还没有读取今天的邀请码，点击下方按钮生成或取回。
                </p>
              )}

              {inviteActionMessage && <p className={styles.successText}>{inviteActionMessage}</p>}
              {inviteActionError && <p className={styles.errorText}>{inviteActionError}</p>}
            </div>

            <div className={styles.actionRow}>
              <button
                type="button"
                onClick={handleGenerateInviteCode}
                className={styles.btnLoginFull}
                disabled={isGeneratingInvite}
              >
                {isGeneratingInvite ? (
                  <>
                    <Loader2 className={styles.spinner} size={16} />
                    处理中...
                  </>
                ) : (
                  <>
                    <Plus size={18} />
                    生成今日邀请码
                  </>
                )}
              </button>

              {generatedInvite && (
                <button
                  type="button"
                  onClick={handleCopyInviteCode}
                  className={styles.btnSecondaryFull}
                >
                  复制邀请码
                </button>
              )}

              <button type="button" onClick={handleLogout} className={styles.btnLogoutFull}>
                <LogOut size={18} />
                退出登录
              </button>
            </div>
          </div>
        </div>
      )
    }

    return (
      <div className={styles.loginContainer}>
        <div className={styles.userInfo}>
          <span className={styles.username}>欢迎，{user.username}</span>
        </div>
        <button onClick={handleLogout} className={styles.btnLogout}>
          登出
        </button>
      </div>
    )
  }

  if (mode === 'full') {
    return (
      <div className={styles.fullMode}>
        <div className={styles.authTabs}>
          <button
            type="button"
            className={`${styles.authTab} ${authMode === 'login' ? styles.authTabActive : ''}`}
            onClick={() => handleModeChange('login')}
          >
            <LogIn size={16} />
            登录
          </button>
          <button
            type="button"
            className={`${styles.authTab} ${authMode === 'register' ? styles.authTabActive : ''}`}
            onClick={() => handleModeChange('register')}
          >
            <Plus size={16} />
            注册
          </button>
        </div>

        <form
          onSubmit={authMode === 'login' ? handleLoginSubmit : handleRegisterSubmit}
          className={styles.loginFormFull}
        >
          {error && <div className={styles.errorBoxFull}>{error}</div>}

          <div className={styles.inputGroup}>
            <label className={styles.label}>账号</label>
            <input
              type="text"
              placeholder="如 degenerates.player"
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              disabled={isSubmitting}
              className={styles.inputFull}
              autoComplete="username"
            />
          </div>

          {authMode === 'register' && (
            <>
              <div className={styles.inputGroup}>
                <label className={styles.label}>用户名</label>
                <input
                  type="text"
                  placeholder="展示给其他玩家的名字"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={isSubmitting}
                  className={styles.inputFull}
                />
              </div>

              <div className={styles.inputGroup}>
                <label className={styles.label}>邀请码</label>
                <input
                  type="text"
                  placeholder="ABCD-EFGH-JKLM"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(formatInviteCode(e.target.value))}
                  disabled={isSubmitting}
                  className={`${styles.inputFull} ${styles.inviteCodeInput}`}
                  autoCapitalize="characters"
                  autoCorrect="off"
                />
              </div>
            </>
          )}

          <div className={styles.inputGroup}>
            <label className={styles.label}>密码</label>
            <input
              type="password"
              placeholder="请输入密码"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
              className={styles.inputFull}
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
            />
          </div>

          {authMode === 'register' && (
            <div className={styles.inputGroup}>
              <label className={styles.label}>确认密码</label>
              <input
                type="password"
                placeholder="请再次输入密码"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isSubmitting}
                className={styles.inputFull}
                autoComplete="new-password"
              />
            </div>
          )}

          <p className={styles.helpText}>
            {authMode === 'login'
              ? '使用已注册账号登录。账号区分格式但会自动转为小写。'
              : '注册需要有效邀请码；成功后会自动登录当前账号。'}
          </p>

          <button type="submit" disabled={isSubmitting} className={styles.btnLoginFull}>
            {isSubmitting ? (
              <>
                <Loader2 className={styles.spinner} size={16} />
                {authMode === 'login' ? '登录中...' : '注册中...'}
              </>
            ) : (
              <>
                {authMode === 'login' ? <LogIn size={18} /> : <Plus size={18} />}
                {authMode === 'login' ? '登录' : '注册并登录'}
              </>
            )}
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className={styles.loginContainer}>
      <form onSubmit={handleLoginSubmit} className={styles.loginForm}>
        {error && <span className={styles.error}>{error}</span>}

        <input
          type="text"
          placeholder="账号"
          value={account}
          onChange={(e) => setAccount(e.target.value)}
          disabled={isSubmitting}
          className={styles.input}
          autoComplete="username"
        />

        <input
          type="password"
          placeholder="密码"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isSubmitting}
          className={styles.input}
          autoComplete="current-password"
        />

        <button type="submit" disabled={isSubmitting} className={styles.btnLogin}>
          {isSubmitting ? '登录中...' : '登录'}
        </button>
      </form>
    </div>
  )
}

export default LoginButton
