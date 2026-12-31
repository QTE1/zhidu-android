import { cloneElement, isValidElement, useEffect, useState, type ReactElement } from 'react'
import { useCoach } from './Coach'

const WELCOME_KEY = 'zhidu.welcome.v1'

// 只有「全新安装、第一次打开」才弹欢迎页：本机已经有过知渡数据（老用户升级）直接跳过。
function firstLaunch() {
  try {
    if (localStorage.getItem(WELCOME_KEY)) return false
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || ''
      if (k === 'henan_zsb_120_state_v1' || (k.startsWith('zhidu.') && k !== WELCOME_KEY)) return false
    }
    return true
  } catch {
    return false
  }
}

type Step = 'home' | 'signup' | 'login'

export function WelcomeGate() {
  const c = useCoach()
  const [open, setOpen] = useState(firstLaunch)
  const [step, setStep] = useState<Step>('home')

  function dismiss() {
    try {
      localStorage.setItem(WELCOME_KEY, '1')
    } catch {}
    setOpen(false)
  }

  useEffect(() => {
    if (!open || !c?.accountUser) return
    try {
      localStorage.setItem(WELCOME_KEY, '1')
    } catch {}
    setOpen(false)
  }, [open, c?.accountUser])

  if (!open || !c?.account) return null

  const accountNode = isValidElement(c.account)
    ? cloneElement(c.account as ReactElement<{ open?: boolean }>, { open: true })
    : c.account

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="知渡账号登录"
      data-testid="welcome-gate"
      className="fixed inset-0 z-[80] flex flex-col overflow-y-auto overscroll-contain bg-[var(--bg-app,#fff)] text-[var(--text-primary)]"
    >
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-[calc(2rem+env(safe-area-inset-top,0px))]">
        {step === 'home' ? (
          <>
            <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-[22px] bg-[var(--text-primary)] text-lg font-bold tracking-wide text-[var(--bg-app)]">
                知渡
              </div>
              <h1 className="display-heading mt-5 text-[28px] font-bold leading-tight">知渡 · 河南专升本</h1>
              <p className="mt-3 max-w-[19rem] text-sm leading-6 text-[var(--text-secondary)]">
                登录知渡账号，学习记录自动备份，换手机用同一邮箱就能找回。
              </p>
            </div>
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setStep('signup')}
                className="pressable w-full rounded-2xl bg-[var(--text-primary)] px-4 py-3.5 text-[15px] font-semibold text-[var(--bg-app)]"
              >
                注册
              </button>
              <button
                type="button"
                onClick={() => setStep('login')}
                className="pressable w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-4 py-3.5 text-[15px] font-semibold"
              >
                登录
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="pressable w-full rounded-2xl px-4 py-3 text-sm font-medium text-[var(--text-secondary)] underline underline-offset-4"
              >
                先进入体验
              </button>
              <p className="caption-micro pt-1 text-center text-[var(--text-muted)]">
                先体验也能随时在「设置 → 账号与备份」里登录。
              </p>
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setStep('home')}
              className="pressable -ml-2 w-fit rounded-full px-2 py-1 text-sm text-[var(--text-secondary)]"
            >
              ← 返回
            </button>
            <h1 className="display-heading mt-3 text-2xl font-bold">
              {step === 'signup' ? '注册知渡账号' : '登录知渡账号'}
            </h1>
            <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
              {step === 'signup'
                ? '填常用邮箱（QQ 邮箱也可以），收到验证码邮件后填进来，第一次验证就完成注册。'
                : '填注册时用的邮箱，收到验证码即可登录。'}
            </p>
            <div className="welcome-account mt-4">{accountNode}</div>
            <button
              type="button"
              onClick={dismiss}
              className="pressable mt-6 w-full py-2 text-center text-sm text-[var(--text-secondary)] underline underline-offset-4"
            >
              先进入体验
            </button>
          </>
        )}
      </div>
    </div>
  )
}