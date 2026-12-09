import {
  ArrowDownwardRounded,
  ArrowUpwardRounded,
  ExpandMoreRounded,
  ForkRightRounded,
  LanguageRounded,
  LinkRounded,
  PowerSettingsNewRounded,
  RefreshRounded,
  RssFeedRounded,
  SettingsRounded,
} from '@mui/icons-material'
import {
  Box,
  Button,
  ButtonGroup,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  LinearProgress,
  Popover,
  TextField,
  Tooltip,
  Typography,
  alpha,
  useTheme,
} from '@mui/material'
import { useLockFn } from 'ahooks'
import dayjs from 'dayjs'
import { useCallback, useEffect, useRef, useState } from 'react'

import { useConnectionSummaryData } from '@/hooks/use-connection-data'
import { useProfiles } from '@/hooks/use-profiles'
import { useTrafficData } from '@/hooks/use-traffic-data'
import { useVerge } from '@/hooks/use-verge'
import { useVisibility } from '@/hooks/use-visibility'
import {
  useAppRefreshers,
  useClashConfigData,
} from '@/providers/app-data-context'
import { patchClashMode, refreshProfileUserinfo } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import parseTraffic from '@/utils/parse-traffic'

import { LiteConnections } from './lite-connections'
import { LiteProfiles } from './lite-profiles'
import { LiteProxies } from './lite-proxies'
import { LiteRules } from './lite-rules'
import { LiteSettingsDrawer } from './lite-settings-drawer'

type LiteTab = 'proxies' | 'profiles' | 'connections' | 'rules'

const USERINFO_REFRESH_INTERVAL_KEY = 'clash-verge-lite-userinfo-interval'

const MODES = [
  { key: 'rule', label: '规则' },
  { key: 'global', label: '全局' },
  { key: 'direct', label: '直连' },
] as const

const TUN_ON_GRADIENT = 'linear-gradient(180deg, #F98F39 0%, #EC6115 100%)'
const TUN_ON_GRADIENT_HOVER =
  'linear-gradient(180deg, #F07A1F 0%, #D9540B 100%)'

interface LiteShellProps {
  onSwitchToClassic: () => void
}

function formatBytes(bytes: number) {
  const [val, unit] = parseTraffic(Math.max(0, bytes || 0))
  return `${val} ${unit}`
}

function computeNextReset(resetDay: number) {
  const now = new Date()
  const y = now.getFullYear()
  const m = now.getMonth()
  const d = now.getDate()

  const clampDate = (year: number, month: number, day: number) => {
    const lastDay = new Date(year, month + 1, 0).getDate()
    return new Date(year, month, Math.min(day, lastDay))
  }

  let next = clampDate(y, m, resetDay)
  if (
    next.getFullYear() === y &&
    next.getMonth() === m &&
    next.getDate() <= d
  ) {
    if (next.getDate() === d) {
      return { month: next.getMonth() + 1, day: next.getDate(), diffDays: 0 }
    }
    next = clampDate(y, m + 1, resetDay)
  }

  const msPerDay = 24 * 60 * 60 * 1000
  const diffDays = Math.round(
    (next.getTime() - new Date(y, m, d).getTime()) / msPerDay,
  )
  return { month: next.getMonth() + 1, day: next.getDate(), diffDays }
}

export const LiteShell = ({ onSwitchToClassic }: LiteShellProps) => {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'
  const pageVisible = useVisibility()

  const [activeTab, setActiveTab] = useState<LiteTab>('proxies')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [capsuleAnchor, setCapsuleAnchor] = useState<HTMLElement | null>(null)
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [resetDayInput, setResetDayInput] = useState('10')
  const [refreshingUserinfo, setRefreshingUserinfo] = useState(false)
  const [lastUserinfoSync, setLastUserinfoSync] = useState<{
    uid: string
    at: number
  } | null>(null)
  const [userinfoRefreshInterval, setUserinfoRefreshInterval] = useState<number>(
    () => {
      try {
        const raw = localStorage.getItem(USERINFO_REFRESH_INTERVAL_KEY)
        if (raw !== null) {
          const parsed = Number(raw)
          if (Number.isFinite(parsed) && parsed >= 0) return parsed
        }
      } catch {
        // ignore storage errors
      }
      return 30
    },
  )

  const { verge, patchVerge } = useVerge()
  const { current: currentProfile, mutateProfiles, patchCurrent } = useProfiles()
  const { clashConfig } = useClashConfigData()
  const { refreshClashConfig, refreshSysproxy } = useAppRefreshers()
  const {
    response: { data: traffic },
  } = useTrafficData({ enabled: pageVisible })
  const {
    response: { data: connSummary },
  } = useConnectionSummaryData({ enabled: pageVisible })

  const sysProxyEnabled = Boolean(verge?.enable_system_proxy)
  const tunEnabled = Boolean(verge?.enable_tun_mode)
  const curMode = (clashConfig?.mode || 'rule').toLowerCase()

  const [downVal, downUnit] = parseTraffic(traffic?.down ?? 0)
  const [upVal, upUnit] = parseTraffic(traffic?.up ?? 0)

  const handleChangeUserinfoRefreshInterval = useCallback((minutes: number) => {
    setUserinfoRefreshInterval(minutes)
    try {
      localStorage.setItem(USERINFO_REFRESH_INTERVAL_KEY, String(minutes))
    } catch {
      // ignore storage errors
    }
  }, [])

  const handleRefreshUserinfo = useLockFn(async (silent = false) => {
    const uid = currentProfile?.uid
    if (!uid || currentProfile?.type !== 'remote') return
    setRefreshingUserinfo(true)
    try {
      const extra = await refreshProfileUserinfo(uid)
      await mutateProfiles()
      setLastUserinfoSync({ uid, at: Date.now() })
      if (!silent) {
        if (extra) {
          showNotice.success('已刷新订阅流量（未重载内核）')
        } else {
          showNotice.info('该订阅未返回流量响应头')
        }
      }
    } catch (err) {
      if (!silent) {
        showNotice.error(err)
      }
    } finally {
      setRefreshingUserinfo(false)
    }
  })

  // useLockFn returns a new wrapper on every render; the timer must read the
  // latest one without resetting its countdown.
  const refreshUserinfoRef = useRef(handleRefreshUserinfo)
  refreshUserinfoRef.current = handleRefreshUserinfo

  // Periodic lightweight Subscription-Userinfo refresh (no core reload)
  useEffect(() => {
    if (
      !currentProfile?.uid ||
      currentProfile.type !== 'remote' ||
      userinfoRefreshInterval <= 0
    ) {
      return
    }
    const timer = window.setInterval(
      () => {
        void refreshUserinfoRef.current(true)
      },
      userinfoRefreshInterval * 60 * 1000,
    )
    return () => window.clearInterval(timer)
  }, [currentProfile?.uid, currentProfile?.type, userinfoRefreshInterval])

  const handleOpenResetDialog = () => {
    const existing = currentProfile?.option?.reset_day
    setResetDayInput(existing ? String(existing) : '1')
    setCapsuleAnchor(null)
    setResetDialogOpen(true)
  }

  const handleSaveResetDay = useLockFn(async () => {
    const uid = currentProfile?.uid
    if (!uid) return
    const parsed = parseInt(resetDayInput, 10)
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 31) {
      showNotice.info('请输入 1 到 31 之间的日期')
      return
    }
    try {
      await patchCurrent({
        option: {
          ...(currentProfile?.option ?? {}),
          reset_day: parsed,
        },
      })
      setResetDialogOpen(false)
      showNotice.success(`已设置每月 ${parsed} 日重置流量`)
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleToggleSysProxy = useLockFn(async () => {
    const next = !sysProxyEnabled
    try {
      await patchVerge({ enable_system_proxy: next })
      await refreshSysproxy()
      showNotice.success(next ? '系统代理已开启' : '系统代理已关闭')
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleToggleTun = useLockFn(async () => {
    const next = !tunEnabled
    try {
      await patchVerge({ enable_tun_mode: next })
      showNotice.success(next ? '已开启增强模式 (TUN)' : '已关闭增强模式 (TUN)')
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleChangeMode = useLockFn(async (mode: string) => {
    try {
      await mutate(() => patchClashMode(mode), {
        id: 'patch-clash-mode',
        errorNotice: false,
      })
      await refreshClashConfig()
    } catch (err) {
      showNotice.error(err)
    }
  })

  const subMetrics = (() => {
    const extra = currentProfile?.extra
    const used = extra ? (extra.upload || 0) + (extra.download || 0) : 0
    const total = extra?.total || 0
    const remain = Math.max(0, total - used)
    const pct = total > 0 ? Math.min(100, (used / total) * 100) : 0
    const expireText = extra?.expire
      ? dayjs.unix(extra.expire).format('YYYY-MM-DD')
      : '长期有效'
    const resetDay = currentProfile?.option?.reset_day ?? null
    const resetInfo = resetDay ? computeNextReset(resetDay) : null
    const resetBadgeText = resetInfo
      ? resetInfo.diffDays === 0
        ? '今日重置'
        : `${resetInfo.diffDays} 天后重置`
      : null
    const resetNextText = resetInfo
      ? resetInfo.diffDays === 0
        ? `今日重置（${resetInfo.month}月${resetInfo.day}日）`
        : `下次 ${resetInfo.month}月${resetInfo.day}日（${resetInfo.diffDays} 天后）`
      : '点击设置每月重置日'

    return {
      used,
      total,
      remain,
      pct,
      expireText,
      resetDay,
      resetBadgeText,
      resetNextText,
    }
  })()

  const borderSubtle = isDark
    ? 'rgba(255,255,255,0.08)'
    : 'rgba(15,23,42,0.08)'

  const activeConnCount = connSummary?.activeConnectionCount ?? 0

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.paper',
        overflow: 'hidden',
      }}
    >
      {/* Unified Top Control Bar */}
      <Box
        sx={{
          px: 2.5,
          pt: 1.75,
          pb: 1.25,
          borderBottom: `1px solid ${borderSubtle}`,
          flexShrink: 0,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          {/* Left: Power Switch + TUN */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Button
              size="small"
              variant={sysProxyEnabled ? 'contained' : 'outlined'}
              disableElevation
              startIcon={<PowerSettingsNewRounded fontSize="small" />}
              onClick={() => void handleToggleSysProxy()}
              sx={{
                borderRadius: 2.5,
                px: 1.75,
                py: 0.7,
                fontWeight: 700,
                textTransform: 'none',
              }}
            >
              {sysProxyEnabled ? '代理已开启' : '点击开启代理'}
            </Button>

            <Tooltip title="增强模式：让游戏、终端等不走系统代理的软件也走代理">
              <Button
                size="small"
                variant={tunEnabled ? 'contained' : 'outlined'}
                color="inherit"
                disableElevation
                onClick={() => void handleToggleTun()}
                sx={{
                  borderRadius: 2.5,
                  px: 1.5,
                  py: 0.7,
                  fontWeight: 600,
                  textTransform: 'none',
                  borderColor: tunEnabled ? 'transparent' : borderSubtle,
                  color: tunEnabled ? '#fff' : 'text.secondary',
                  ...(tunEnabled && {
                    background: TUN_ON_GRADIENT,
                    '&:hover': { background: TUN_ON_GRADIENT_HOVER },
                  }),
                }}
              >
                TUN {tunEnabled ? '开' : '关'}
              </Button>
            </Tooltip>
          </Box>

          {/* Right: Mode + Fixed-size Speed Pill + Settings */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <ButtonGroup size="small">
              {MODES.map((m) => (
                <Button
                  key={m.key}
                  variant={curMode === m.key ? 'contained' : 'outlined'}
                  disableElevation
                  onClick={() => void handleChangeMode(m.key)}
                  sx={{ fontWeight: 600, px: 1.5 }}
                >
                  {m.label}
                </Button>
              ))}
            </ButtonGroup>

            <Box
              sx={{
                display: { xs: 'none', md: 'flex' },
                alignItems: 'center',
                gap: 1.25,
                px: 1.5,
                height: 32,
                flexShrink: 0,
                whiteSpace: 'nowrap',
                borderRadius: 2,
                bgcolor: isDark
                  ? 'rgba(255,255,255,0.04)'
                  : 'rgba(248,250,252,1)',
                border: `1px solid ${borderSubtle}`,
                fontVariantNumeric: 'tabular-nums',
                userSelect: 'none',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <ArrowDownwardRounded
                  sx={{ fontSize: 13, color: '#10b981', flexShrink: 0 }}
                />
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    fontWeight: 600,
                    width: 78,
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                    lineHeight: 1,
                  }}
                >
                  {downVal} {downUnit}/s
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <ArrowUpwardRounded
                  sx={{ fontSize: 13, color: '#3b82f6', flexShrink: 0 }}
                />
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{
                    fontWeight: 600,
                    width: 78,
                    textAlign: 'right',
                    whiteSpace: 'nowrap',
                    lineHeight: 1,
                  }}
                >
                  {upVal} {upUnit}/s
                </Typography>
              </Box>
            </Box>

            <Tooltip title="设置">
              <IconButton size="small" onClick={() => setSettingsOpen(true)}>
                <SettingsRounded fontSize="small" />
              </IconButton>
            </Tooltip>
          </Box>
        </Box>

        {/* Primary 4 Tabs + Refined Subscription Traffic & Reset Capsule */}
        <Box
          sx={{
            mt: 1.5,
            pt: 1.25,
            borderTop: `1px solid ${borderSubtle}`,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 1,
          }}
        >
          {(
            [
              {
                key: 'proxies',
                label: '代理',
                icon: <LanguageRounded fontSize="small" />,
              },
              {
                key: 'profiles',
                label: '订阅',
                icon: <RssFeedRounded fontSize="small" />,
              },
              {
                key: 'connections',
                label: '连接',
                icon: <LinkRounded fontSize="small" />,
                badge: activeConnCount,
              },
              {
                key: 'rules',
                label: '规则',
                icon: <ForkRightRounded fontSize="small" />,
              },
            ] as Array<{
              key: LiteTab
              label: string
              icon: React.ReactNode
              badge?: number
            }>
          ).map((tab) => {
            const active = activeTab === tab.key
            return (
              <Button
                key={tab.key}
                size="small"
                startIcon={tab.icon}
                onClick={() => setActiveTab(tab.key)}
                sx={{
                  borderRadius: 2,
                  px: 1.75,
                  py: 0.6,
                  fontWeight: 700,
                  textTransform: 'none',
                  bgcolor: active
                    ? isDark
                      ? alpha(theme.palette.primary.main, 0.22)
                      : alpha(theme.palette.primary.main, 0.12)
                    : 'transparent',
                  color: active ? 'primary.main' : 'text.secondary',
                  '&:hover': {
                    bgcolor: active
                      ? alpha(theme.palette.primary.main, 0.2)
                      : isDark
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(15,23,42,0.05)',
                  },
                }}
              >
                {tab.label}
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <Box
                    component="span"
                    sx={{
                      ml: 0.75,
                      px: 0.75,
                      py: 0.1,
                      borderRadius: 99,
                      fontSize: 11,
                      fontWeight: 600,
                      lineHeight: 1.4,
                      fontVariantNumeric: 'tabular-nums',
                      bgcolor: active
                        ? alpha(theme.palette.primary.main, 0.18)
                        : isDark
                          ? 'rgba(255,255,255,0.1)'
                          : 'rgba(15,23,42,0.08)',
                      color: active ? 'primary.main' : 'text.secondary',
                    }}
                  >
                    {tab.badge}
                  </Box>
                )}
              </Button>
            )
          })}

          {/* Option C Refined Capsule: Subscription + Remaining Traffic + Reset Countdown + Light Refresh */}
          {currentProfile && (
            <Box
              sx={{
                ml: 'auto',
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
              }}
            >
              <Box
                component="button"
                type="button"
                onClick={(e) => setCapsuleAnchor(e.currentTarget)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.25,
                  px: 1.5,
                  py: 0.5,
                  borderRadius: 99,
                  cursor: 'pointer',
                  bgcolor: isDark
                    ? 'rgba(255,255,255,0.05)'
                    : 'rgba(248,250,252,1)',
                  border: `1px solid ${borderSubtle}`,
                  color: 'inherit',
                  fontFamily: 'inherit',
                  transition: 'background-color 0.15s',
                  '&:hover': {
                    bgcolor: isDark
                      ? 'rgba(255,255,255,0.09)'
                      : 'rgba(241,245,249,1)',
                  },
                }}
              >
                <Typography
                  variant="caption"
                  noWrap
                  sx={{
                    display: { xs: 'none', sm: 'block' },
                    fontWeight: 500,
                    color: 'text.disabled',
                    maxWidth: 115,
                  }}
                >
                  {currentProfile.name || '未命名订阅'}
                </Typography>

                {subMetrics.total > 0 && (
                  <>
                    <Box
                      component="span"
                      sx={{
                        color: isDark
                          ? 'rgba(255,255,255,0.2)'
                          : 'rgba(15,23,42,0.18)',
                        fontSize: 12,
                      }}
                    >
                      |
                    </Box>
                    <Box
                      component="span"
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'baseline',
                        gap: 0.5,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <Typography variant="caption" color="text.secondary">
                        剩余
                      </Typography>
                      <Typography
                        component="strong"
                        sx={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: 'text.primary',
                        }}
                      >
                        {formatBytes(subMetrics.remain)}
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{ fontSize: 11, color: 'text.disabled' }}
                      >
                        / {formatBytes(subMetrics.total)}
                      </Typography>
                    </Box>
                  </>
                )}

                {subMetrics.resetBadgeText ? (
                  <Box
                    component="span"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      px: 1,
                      py: 0.2,
                      borderRadius: 99,
                      fontSize: 12,
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      bgcolor: alpha(theme.palette.primary.main, 0.1),
                      border: `1px solid ${alpha(theme.palette.primary.main, 0.28)}`,
                      color: 'primary.main',
                    }}
                  >
                    {subMetrics.resetBadgeText}
                  </Box>
                ) : (
                  <Box
                    component="span"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      px: 1,
                      py: 0.2,
                      borderRadius: 99,
                      fontSize: 11,
                      fontWeight: 600,
                      bgcolor: isDark
                        ? 'rgba(255,255,255,0.06)'
                        : 'rgba(15,23,42,0.05)',
                      color: 'text.secondary',
                    }}
                  >
                    设置重置日
                  </Box>
                )}

                <ExpandMoreRounded
                  sx={{ fontSize: 16, color: 'text.disabled' }}
                />
              </Box>

              {currentProfile.type === 'remote' && (
                <Tooltip title="仅刷新流量信息（不重载内核、不断连）">
                  <IconButton
                    size="small"
                    disabled={refreshingUserinfo}
                    onClick={() => void handleRefreshUserinfo(false)}
                    sx={{
                      width: 30,
                      height: 30,
                      border: `1px solid ${borderSubtle}`,
                      bgcolor: isDark
                        ? 'rgba(255,255,255,0.05)'
                        : 'rgba(248,250,252,1)',
                      '&:hover': {
                        bgcolor: alpha(theme.palette.primary.main, 0.1),
                        color: 'primary.main',
                      },
                    }}
                  >
                    <RefreshRounded
                      sx={{
                        fontSize: 16,
                        animation: refreshingUserinfo
                          ? 'liteSpin 0.7s linear infinite'
                          : 'none',
                        '@keyframes liteSpin': {
                          '0%': { transform: 'rotate(0deg)' },
                          '100%': { transform: 'rotate(360deg)' },
                        },
                      }}
                    />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
          )}
        </Box>
      </Box>

      {/* Subscription Detail Popover */}
      <Popover
        open={Boolean(capsuleAnchor)}
        anchorEl={capsuleAnchor}
        onClose={() => setCapsuleAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              width: 310,
              borderRadius: 3,
              p: 2,
              border: `1px solid ${borderSubtle}`,
            },
          },
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            mb: 1.5,
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" noWrap sx={{ fontWeight: 700 }}>
              {currentProfile?.name || '未命名订阅'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              流量刷新：
              {lastUserinfoSync && lastUserinfoSync.uid === currentProfile?.uid
                ? dayjs(lastUserinfoSync.at).fromNow()
                : currentProfile?.updated
                  ? dayjs.unix(currentProfile.updated).fromNow()
                  : '未刷新'}
            </Typography>
          </Box>
          <Button
            size="small"
            onClick={handleOpenResetDialog}
            sx={{ textTransform: 'none', fontSize: 12, fontWeight: 600 }}
          >
            设置重置日
          </Button>
        </Box>

        {subMetrics.total > 0 && (
          <Box sx={{ mb: 1.75, fontVariantNumeric: 'tabular-nums' }}>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                mb: 0.75,
              }}
            >
              <Typography variant="caption" color="text.secondary">
                已用 <strong>{formatBytes(subMetrics.used)}</strong>
              </Typography>
              <Typography variant="caption" color="text.secondary">
                剩余{' '}
                <strong style={{ color: '#10b981' }}>
                  {formatBytes(subMetrics.remain)}
                </strong>{' '}
                / {formatBytes(subMetrics.total)}
              </Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={subMetrics.pct}
              sx={{ height: 6, borderRadius: 99 }}
            />
          </Box>
        )}

        <Divider sx={{ my: 1 }} />

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Typography variant="body2" color="text.secondary">
              到期时间
            </Typography>
            <Typography
              variant="body2"
              sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
            >
              {subMetrics.expireText}
            </Typography>
          </Box>

          <Divider />

          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
            }}
          >
            <Typography variant="body2" color="text.secondary">
              重置日期
            </Typography>
            <Box sx={{ textAlign: 'right' }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {subMetrics.resetDay ? `每月${subMetrics.resetDay}日` : '未设置'}
              </Typography>
              <Typography
                variant="caption"
                color="primary.main"
                onClick={handleOpenResetDialog}
                sx={{ cursor: 'pointer', fontWeight: 500 }}
              >
                {subMetrics.resetNextText}
              </Typography>
            </Box>
          </Box>
        </Box>
      </Popover>

      {/* Edit Monthly Reset Day Dialog */}
      <Dialog
        open={resetDialogOpen}
        onClose={() => setResetDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontSize: 16, fontWeight: 700, pb: 1 }}>
          设置每月流量重置日
        </DialogTitle>
        <DialogContent>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'block', mb: 2 }}
          >
            订阅响应头通常不包含每月重置日。填写一次后，首页会自动推算下次重置日期与倒计时。
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
            <Typography variant="body2">每月</Typography>
            <TextField
              size="small"
              type="number"
              value={resetDayInput}
              onChange={(e) => setResetDayInput(e.target.value)}
              slotProps={{ htmlInput: { min: 1, max: 31 } }}
              sx={{ width: 96 }}
            />
            <Typography variant="body2">日</Typography>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button size="small" onClick={() => setResetDialogOpen(false)}>
            取消
          </Button>
          <Button
            size="small"
            variant="contained"
            disableElevation
            onClick={() => void handleSaveResetDay()}
          >
            保存
          </Button>
        </DialogActions>
      </Dialog>

      {/* Active Page Body */}
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        {activeTab === 'proxies' && <LiteProxies mode={curMode} />}
        {activeTab === 'profiles' && <LiteProfiles />}
        {activeTab === 'connections' && <LiteConnections />}
        {activeTab === 'rules' && <LiteRules />}
      </Box>

      <LiteSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSwitchToClassic={onSwitchToClassic}
        userinfoRefreshInterval={userinfoRefreshInterval}
        onChangeUserinfoRefreshInterval={handleChangeUserinfoRefreshInterval}
      />
    </Box>
  )
}
