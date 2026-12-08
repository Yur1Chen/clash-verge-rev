import {
  CloseRounded,
  DarkModeRounded,
  LightModeRounded,
  OpenInNewRounded,
  TerminalRounded,
} from '@mui/icons-material'
import {
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  MenuItem,
  Select,
  Switch,
  Typography,
  useTheme,
} from '@mui/material'
import { useLockFn } from 'ahooks'

import { useClash, useClashInfo } from '@/hooks/use-clash'
import { useVerge } from '@/hooks/use-verge'
import { copyClashEnv } from '@/services/cmds'
import { showNotice } from '@/services/notice-service'
import { useSetThemeMode, useThemeMode } from '@/services/states'

interface LiteSettingsDrawerProps {
  open: boolean
  onClose: () => void
  onSwitchToClassic: () => void
  userinfoRefreshInterval?: number
  onChangeUserinfoRefreshInterval?: (minutes: number) => void
}

export const LiteSettingsDrawer = ({
  open,
  onClose,
  onSwitchToClassic,
  userinfoRefreshInterval = 30,
  onChangeUserinfoRefreshInterval,
}: LiteSettingsDrawerProps) => {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'
  const themeMode = useThemeMode()
  const setThemeMode = useSetThemeMode()
  const { verge, patchVerge } = useVerge()
  const { clash, version, patchClash } = useClash()
  const { clashInfo } = useClashInfo()

  const handleToggleVerge = useLockFn(
    async (
      key: 'enable_auto_launch' | 'enable_silent_start',
      value: boolean,
    ) => {
      try {
        await patchVerge({ [key]: value })
      } catch (err) {
        showNotice.error(err)
      }
    },
  )

  const handleToggleAllowLan = useLockFn(async (value: boolean) => {
    try {
      await patchClash({ 'allow-lan': value })
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleToggleTheme = useLockFn(async () => {
    const next = themeMode === 'dark' ? 'light' : 'dark'
    try {
      await patchVerge({ theme_mode: next })
      setThemeMode(next)
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleCopyEnv = useLockFn(async () => {
    try {
      await copyClashEnv()
      showNotice.success('已复制终端代理命令')
    } catch (err) {
      showNotice.error(err)
    }
  })

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          sx: {
            width: 320,
            maxWidth: '88vw',
            display: 'flex',
            flexDirection: 'column',
          },
        },
      }}
    >
      <Box
        sx={{
          px: 2.5,
          py: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}`,
        }}
      >
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          设置
        </Typography>
        <IconButton size="small" onClick={onClose}>
          <CloseRounded fontSize="small" />
        </IconButton>
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5, display: 'flex', flexDirection: 'column', gap: 2.5 }}>
        {/* Basic Toggles */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            常用偏好
          </Typography>

          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                开机自动启动
              </Typography>
              <Typography variant="caption" color="text.secondary">
                登录 Windows 后自动运行
              </Typography>
            </Box>
            <Switch
              size="small"
              checked={Boolean(verge?.enable_auto_launch)}
              onChange={(_, checked) => void handleToggleVerge('enable_auto_launch', checked)}
            />
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                静默启动
              </Typography>
              <Typography variant="caption" color="text.secondary">
                启动后收起至系统托盘
              </Typography>
            </Box>
            <Switch
              size="small"
              checked={Boolean(verge?.enable_silent_start)}
              onChange={(_, checked) => void handleToggleVerge('enable_silent_start', checked)}
            />
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                允许局域网共享
              </Typography>
              <Typography variant="caption" color="text.secondary">
                手机 / 游戏机可连接本机代理
              </Typography>
            </Box>
            <Switch
              size="small"
              checked={Boolean(clash?.['allow-lan'])}
              onChange={(_, checked) => void handleToggleAllowLan(checked)}
            />
          </Box>

          {onChangeUserinfoRefreshInterval && (
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pt: 0.5 }}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  流量轻量自动刷新
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  仅拉取响应头，不重载内核
                </Typography>
              </Box>
              <Select
                size="small"
                value={userinfoRefreshInterval}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  onChangeUserinfoRefreshInterval(val)
                  showNotice.success(val > 0 ? `已设为每 ${val} 分钟静默刷新流量` : '已关闭流量自动刷新')
                }}
                sx={{ fontSize: 12, height: 30, borderRadius: 2, minWidth: 96 }}
              >
                <MenuItem value={0} sx={{ fontSize: 12 }}>关闭</MenuItem>
                <MenuItem value={15} sx={{ fontSize: 12 }}>15 分钟</MenuItem>
                <MenuItem value={30} sx={{ fontSize: 12 }}>30 分钟</MenuItem>
                <MenuItem value={60} sx={{ fontSize: 12 }}>60 分钟</MenuItem>
              </Select>
            </Box>
          )}

          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pt: 0.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              外观主题
            </Typography>
            <Button
              size="small"
              variant="outlined"
              startIcon={themeMode === 'dark' ? <LightModeRounded fontSize="small" /> : <DarkModeRounded fontSize="small" />}
              onClick={() => void handleToggleTheme()}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              {themeMode === 'dark' ? '切到浅色' : '切到深色'}
            </Button>
          </Box>
        </Box>

        <Divider />

        {/* Utility & Core Info */}
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
            实用工具与内核
          </Typography>
          <Box
            sx={{
              p: 1.5,
              borderRadius: 2.5,
              bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(248,250,252,1)',
              border: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 0.75,
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="caption" color="text.secondary">
                代理核心
              </Typography>
              <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                {version || '-'}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <Typography variant="caption" color="text.secondary">
                混合端口
              </Typography>
              <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                127.0.0.1:{clashInfo?.mixed_port ?? verge?.verge_mixed_port ?? 7897}
              </Typography>
            </Box>
          </Box>

          <Button
            fullWidth
            size="small"
            variant="outlined"
            startIcon={<TerminalRounded fontSize="small" />}
            onClick={() => void handleCopyEnv()}
            sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
          >
            复制终端代理命令
          </Button>
        </Box>
      </Box>

      <Box
        sx={{
          p: 2,
          borderTop: `1px solid ${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}`,
        }}
      >
        <Button
          fullWidth
          size="small"
          color="inherit"
          startIcon={<OpenInNewRounded fontSize="small" />}
          onClick={() => {
            onClose()
            onSwitchToClassic()
          }}
          sx={{
            borderRadius: 2,
            textTransform: 'none',
            color: 'text.secondary',
            fontSize: 12,
          }}
        >
          临时切换到原版完整界面
        </Button>
      </Box>
    </Drawer>
  )
}
