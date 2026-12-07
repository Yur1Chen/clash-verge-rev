import {
  ArrowDownwardRounded,
  ArrowUpwardRounded,
  ForkRightRounded,
  LanguageRounded,
  PowerSettingsNewRounded,
  RssFeedRounded,
  SettingsRounded,
} from '@mui/icons-material'
import {
  Box,
  Button,
  ButtonGroup,
  IconButton,
  Tooltip,
  Typography,
  alpha,
  useTheme,
} from '@mui/material'
import { useLockFn } from 'ahooks'
import { useState } from 'react'

import { useProfiles } from '@/hooks/use-profiles'
import { useTrafficData } from '@/hooks/use-traffic-data'
import { useVerge } from '@/hooks/use-verge'
import {
  useAppRefreshers,
  useClashConfigData,
} from '@/providers/app-data-context'
import { patchClashMode } from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import parseTraffic from '@/utils/parse-traffic'

import { LiteProfiles } from './lite-profiles'
import { LiteProxies } from './lite-proxies'
import { LiteRules } from './lite-rules'
import { LiteSettingsDrawer } from './lite-settings-drawer'

type LiteTab = 'proxies' | 'profiles' | 'rules'
const MODES = [
  { key: 'rule', label: '规则' },
  { key: 'global', label: '全局' },
  { key: 'direct', label: '直连' },
] as const

interface LiteShellProps {
  onSwitchToClassic: () => void
}

export const LiteShell = ({ onSwitchToClassic }: LiteShellProps) => {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'
  const [activeTab, setActiveTab] = useState<LiteTab>('proxies')
  const [settingsOpen, setSettingsOpen] = useState(false)

  const { verge, patchVerge } = useVerge()
  const { current: currentProfile } = useProfiles()
  const { clashConfig } = useClashConfigData()
  const { refreshClashConfig, refreshSysproxy } = useAppRefreshers()
  const {
    response: { data: traffic },
  } = useTrafficData({ enabled: true })

  const sysProxyEnabled = Boolean(verge?.enable_system_proxy)
  const tunEnabled = Boolean(verge?.enable_tun_mode)
  const curMode = (clashConfig?.mode || 'rule').toLowerCase()

  const [downVal, downUnit] = parseTraffic(traffic?.down ?? 0)
  const [upVal, upUnit] = parseTraffic(traffic?.up ?? 0)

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

  const borderSubtle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'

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
                color={tunEnabled ? 'primary' : 'inherit'}
                disableElevation
                onClick={() => void handleToggleTun()}
                sx={{
                  borderRadius: 2.5,
                  px: 1.5,
                  py: 0.7,
                  fontWeight: 600,
                  textTransform: 'none',
                  borderColor: borderSubtle,
                  color: tunEnabled ? '#fff' : 'text.secondary',
                }}
              >
                TUN {tunEnabled ? '开' : '关'}
              </Button>
            </Tooltip>
          </Box>

          {/* Right: Mode + Speed + Settings */}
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
                py: 0.6,
                borderRadius: 2,
                bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(248,250,252,1)',
                border: `1px solid ${borderSubtle}`,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                <ArrowDownwardRounded sx={{ fontSize: 13, color: '#10b981' }} />
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                  {downVal} {downUnit}/s
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25 }}>
                <ArrowUpwardRounded sx={{ fontSize: 13, color: '#3b82f6' }} />
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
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

        {/* Primary 3 Tabs */}
        <Box
          sx={{
            mt: 1.5,
            pt: 1.25,
            borderTop: `1px solid ${borderSubtle}`,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
          }}
        >
          {(
            [
              { key: 'proxies', label: '代理', icon: <LanguageRounded fontSize="small" /> },
              { key: 'profiles', label: '订阅', icon: <RssFeedRounded fontSize="small" /> },
              { key: 'rules', label: '规则', icon: <ForkRightRounded fontSize="small" /> },
            ] as const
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
              </Button>
            )
          })}

          <Typography
            variant="caption"
            color="text.secondary"
            noWrap
            sx={{ ml: 'auto', display: { xs: 'none', sm: 'block' }, maxWidth: 200 }}
          >
            当前订阅：{currentProfile?.name || '未选择'}
          </Typography>
        </Box>
      </Box>

      {/* Active Page Body */}
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        {activeTab === 'proxies' && <LiteProxies mode={curMode} />}
        {activeTab === 'profiles' && <LiteProfiles />}
        {activeTab === 'rules' && <LiteRules />}
      </Box>

      <LiteSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSwitchToClassic={onSwitchToClassic}
      />
    </Box>
  )
}
