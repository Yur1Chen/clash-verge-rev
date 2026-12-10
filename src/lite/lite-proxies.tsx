import {
  CheckCircleRounded,
  RefreshRounded,
  SearchRounded,
  SortRounded,
  VisibilityOffRounded,
} from '@mui/icons-material'
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  InputAdornment,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material'
import { useLockFn } from 'ahooks'
import { useEffect, useMemo, useState } from 'react'

import { useProxySelection } from '@/hooks/use-proxy-selection'
import { useVerge } from '@/hooks/use-verge'
import { useAppRefreshers, useProxiesData } from '@/providers/app-data-context'
import delayManager from '@/services/delay'
import { showNotice } from '@/services/notice-service'
import {
  isInteractableMember,
  resolveMember,
  type InteractableProxyMember,
  type ProxyGroupView,
} from '@/types/proxy-view'

import { detectNodeRegion, stripRegionFlags, type RegionInfo } from './region-utils'

interface LiteProxiesProps {
  mode: string
}

function getDelayDisplay(delay: number) {
  if (delay === -2) {
    return { text: '测速中...', color: '#3b82f6', dot: '#3b82f6', isTimeout: false }
  }
  if (delay < 0) {
    return { text: '未测速', color: '#94a3b8', dot: '#cbd5e1', isTimeout: false }
  }
  if (delay === 0 || delay >= 1e5) {
    return { text: '超时', color: '#ef4444', dot: '#ef4444', isTimeout: true }
  }
  if (delay < 100) {
    return { text: `${delay} ms`, color: '#10b981', dot: '#10b981', isTimeout: false }
  }
  if (delay < 250) {
    return { text: `${delay} ms`, color: '#f59e0b', dot: '#f59e0b', isTimeout: false }
  }
  return { text: `${delay} ms`, color: '#ef4444', dot: '#ef4444', isTimeout: false }
}

export const LiteProxies = ({ mode }: LiteProxiesProps) => {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'
  const { verge } = useVerge()
  const { proxyView, isProxyViewPending } = useProxiesData()
  const { refreshProxy } = useAppRefreshers()
  const { select } = useProxySelection({
    onError: (err) => showNotice.error(err),
  })

  const [selectedGroupName, setSelectedGroupName] = useState<string>('')
  const [regionFilter, setRegionFilter] = useState<string>('ALL')
  const [search, setSearch] = useState('')
  const [sortByPing, setSortByPing] = useState(true)
  const [hideTimeout, setHideTimeout] = useState(false)
  const [testing, setTesting] = useState(false)
  const [delayTick, setDelayTick] = useState(0)

  const groups: ProxyGroupView[] = useMemo(() => {
    if (!proxyView) return []
    if (mode === 'global') {
      return proxyView.global ? [proxyView.global] : []
    }
    return proxyView.groups.filter((g) => !g.hidden)
  }, [proxyView, mode])

  const activeGroup = useMemo(() => {
    if (groups.length === 0) return undefined
    return groups.find((g) => g.name === selectedGroupName) ?? groups[0]
  }, [groups, selectedGroupName])

  useEffect(() => {
    if (!activeGroup) return
    return delayManager.addGroupListener(activeGroup.name, () => {
      setDelayTick((t) => t + 1)
    })
  }, [activeGroup])

  const members: InteractableProxyMember[] = useMemo(() => {
    if (!proxyView || !activeGroup) return []
    return activeGroup.members
      .map((ref) => resolveMember(proxyView, ref))
      .filter(isInteractableMember)
  }, [proxyView, activeGroup])

  const memberItems = useMemo(() => {
    void delayTick
    const groupName = activeGroup?.name ?? ''
    return members.map((member) => {
      const name = member.ref.name
      const isGroup = member.kind === 'group'
      const delay = delayManager.getDelayFix(member, groupName)
      const region: RegionInfo = isGroup
        ? { key: 'GROUP', label: '策略', flag: '✨' }
        : detectNodeRegion(name)
      return { member, name, isGroup, delay, region }
    })
  }, [members, activeGroup?.name, delayTick])

  const regionPills = useMemo(() => {
    const counts = new Map<string, { info: RegionInfo; count: number }>()
    for (const item of memberItems) {
      if (item.isGroup) continue
      const existing = counts.get(item.region.key)
      if (existing) {
        existing.count += 1
      } else {
        counts.set(item.region.key, { info: item.region, count: 1 })
      }
    }
    return Array.from(counts.values()).sort((a, b) => {
      if (a.info.key === 'OTHER') return 1
      if (b.info.key === 'OTHER') return -1
      return b.count - a.count
    })
  }, [memberItems])

  const effectiveRegion = useMemo(() => {
    if (regionFilter === 'ALL') return 'ALL'
    return regionPills.some((r) => r.info.key === regionFilter)
      ? regionFilter
      : 'ALL'
  }, [regionFilter, regionPills])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = memberItems.filter((item) => {
      if (effectiveRegion !== 'ALL') {
        if (item.isGroup || item.region.key !== effectiveRegion) return false
      }
      if (q && !item.name.toLowerCase().includes(q) && !item.region.label.toLowerCase().includes(q)) {
        return false
      }
      if (hideTimeout && !item.isGroup) {
        const { isTimeout } = getDelayDisplay(item.delay)
        if (isTimeout) return false
      }
      return true
    })

    if (!sortByPing) return list

    return [...list].sort((a, b) => {
      if (a.isGroup !== b.isGroup) return a.isGroup ? -1 : 1
      const da = a.delay > 0 && a.delay < 1e5 ? a.delay : 999999
      const db = b.delay > 0 && b.delay < 1e5 ? b.delay : 999999
      return da - db
    })
  }, [memberItems, effectiveRegion, search, hideTimeout, sortByPing])

  const handleTestGroup = useLockFn(async () => {
    if (!activeGroup || members.length === 0) return
    setTesting(true)
    try {
      const timeout = verge?.default_latency_timeout || 10000
      await delayManager.checkListDelay(members, activeGroup.name, timeout)
      await refreshProxy()
      setDelayTick((t) => t + 1)
    } catch (err) {
      showNotice.error(err)
    } finally {
      setTesting(false)
    }
  })

  if (mode === 'direct') {
    return (
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          p: 4,
          textAlign: 'center',
        }}
      >
        <Typography variant="h6" sx={{ fontWeight: 600 }}>
          当前为「直连模式」
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          所有网络流量均直接连接，不经过任何代理节点。切换到「规则」或「全局」模式即可选择节点。
        </Typography>
      </Box>
    )
  }

  if (isProxyViewPending && groups.length === 0) {
    return (
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <CircularProgress size={28} />
      </Box>
    )
  }

  if (!activeGroup) {
    return (
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          p: 4,
          textAlign: 'center',
        }}
      >
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
          暂无可用代理组
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
          请先前往「订阅」页导入并启用一个订阅配置。
        </Typography>
      </Box>
    )
  }

  const borderSubtle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'
  const cardBg = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(248,250,252,0.9)'

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        overflow: 'hidden',
      }}
    >
      {/* Left Strategy Group Rail */}
      <Box
        sx={{
          width: { xs: '100%', sm: 210 },
          flexShrink: 0,
          borderRight: { xs: 'none', sm: `1px solid ${borderSubtle}` },
          borderBottom: { xs: `1px solid ${borderSubtle}`, sm: 'none' },
          bgcolor: isDark ? 'rgba(255,255,255,0.015)' : 'rgba(248,250,252,0.7)',
          p: 1.5,
          display: 'flex',
          flexDirection: { xs: 'row', sm: 'column' },
          gap: 0.75,
          overflowX: { xs: 'auto', sm: 'hidden' },
          overflowY: { xs: 'hidden', sm: 'auto' },
        }}
      >
        <Typography
          variant="caption"
          sx={{
            display: { xs: 'none', sm: 'block' },
            px: 1,
            pb: 0.5,
            fontWeight: 700,
            color: 'text.secondary',
            letterSpacing: 0.5,
          }}
        >
          策略组 ({groups.length})
        </Typography>
        {groups.map((g) => {
          const isActive = g.name === activeGroup.name
          return (
            <Box
              key={g.name}
              onClick={() => {
                setSelectedGroupName(g.name)
                setRegionFilter('ALL')
              }}
              sx={{
                flexShrink: 0,
                px: 1.5,
                py: 1.1,
                borderRadius: 2.5,
                cursor: 'pointer',
                border: '1px solid',
                borderColor: isActive
                  ? theme.palette.primary.main
                  : 'transparent',
                bgcolor: isActive
                  ? isDark
                    ? alpha(theme.palette.primary.main, 0.16)
                    : '#ffffff'
                  : 'transparent',
                boxShadow: isActive && !isDark ? '0 1px 4px rgba(15,23,42,0.06)' : 'none',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: isActive
                    ? undefined
                    : isDark
                      ? 'rgba(255,255,255,0.05)'
                      : 'rgba(255,255,255,0.8)',
                },
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: isActive ? 700 : 600 }}
                  color={isActive ? 'primary.main' : 'text.primary'}
                  noWrap
                >
                  {g.name}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    px: 0.75,
                    py: 0.1,
                    borderRadius: 1,
                    bgcolor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)',
                    color: 'text.secondary',
                    fontSize: 11,
                  }}
                >
                  {g.members.length}
                </Typography>
              </Box>
              <Typography
                variant="caption"
                color="text.secondary"
                noWrap
                sx={{ display: 'block', mt: 0.25, maxWidth: { xs: 140, sm: '100%' } }}
              >
                {g.now || '未选择'}
              </Typography>
            </Box>
          )
        })}
      </Box>

      {/* Right Node Picker */}
      <Box
        sx={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          p: 2,
          gap: 1.5,
          overflow: 'hidden',
        }}
      >
        {/* Header + Plain Chinese Actions */}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
              {activeGroup.name}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              当前生效：{activeGroup.now || '未选择'} · 共 {filteredItems.length} 个节点
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              disabled={testing}
              startIcon={
                testing ? <CircularProgress size={14} /> : <RefreshRounded fontSize="small" />
              }
              onClick={() => void handleTestGroup()}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              {testing ? '测速中' : '一键测速'}
            </Button>
            <Button
              size="small"
              variant={sortByPing ? 'contained' : 'outlined'}
              disableElevation
              startIcon={<SortRounded fontSize="small" />}
              onClick={() => setSortByPing((v) => !v)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              按延迟
            </Button>
            <Button
              size="small"
              variant={hideTimeout ? 'contained' : 'outlined'}
              disableElevation
              startIcon={<VisibilityOffRounded fontSize="small" />}
              onClick={() => setHideTimeout((v) => !v)}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              隐藏超时
            </Button>
          </Box>
        </Box>

        {/* Search Input */}
        <TextField
          size="small"
          fullWidth
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="搜索节点名称或地区（如 香港、东京、新加坡）..."
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRounded fontSize="small" color="action" />
                </InputAdornment>
              ),
              sx: { borderRadius: 2.5, fontSize: 13 },
            },
          }}
        />

        {/* Auto-Extracted Region Filter Pills */}
        {regionPills.length > 0 && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            <Chip
              size="small"
              label={`全部 (${memberItems.length})`}
              onClick={() => setRegionFilter('ALL')}
              color={effectiveRegion === 'ALL' ? 'primary' : 'default'}
              variant={effectiveRegion === 'ALL' ? 'filled' : 'outlined'}
              sx={{ fontWeight: 600, fontSize: 12 }}
            />
            {regionPills.map(({ info, count }) => (
              <Chip
                key={info.key}
                size="small"
                label={`${info.flag} ${info.label} (${count})`}
                onClick={() => setRegionFilter(info.key)}
                color={effectiveRegion === info.key ? 'primary' : 'default'}
                variant={effectiveRegion === info.key ? 'filled' : 'outlined'}
                sx={{ fontWeight: 500, fontSize: 12 }}
              />
            ))}
          </Box>
        )}

        {/* Node Grid */}
        <Box
          sx={{
            flex: 1,
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 1,
            alignContent: 'start',
            pr: 0.5,
          }}
        >
          {filteredItems.length === 0 ? (
            <Box sx={{ gridColumn: '1 / -1', py: 6, textAlign: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                当前筛选条件下没有匹配的节点
              </Typography>
            </Box>
          ) : (
            filteredItems.map((item) => {
              const isSelected = activeGroup.now === item.name
              const delayInfo = getDelayDisplay(item.delay)
              const displayName = stripRegionFlags(item.name)
              return (
                <Box
                  key={`${item.member.kind}-${item.name}`}
                  onClick={() => {
                    if (!['Selector', 'URLTest', 'Fallback'].includes(activeGroup.type)) return
                    select(activeGroup.name, item.name, activeGroup.fixed)
                  }}
                  sx={{
                    px: 1.5,
                    py: 1.05,
                    minHeight: 44,
                    borderRadius: 2.5,
                    border: '1px solid',
                    borderColor: isSelected
                      ? theme.palette.primary.main
                      : borderSubtle,
                    bgcolor: isSelected
                      ? alpha(theme.palette.primary.main, isDark ? 0.16 : 0.08)
                      : cardBg,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1.25,
                    transition: 'all 0.14s ease',
                    '&:hover': {
                      borderColor: theme.palette.primary.main,
                    },
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      minWidth: 0,
                      flex: 1,
                    }}
                  >
                    <Typography component="span" sx={{ fontSize: 16, lineHeight: 1, flexShrink: 0 }}>
                      {item.region.flag}
                    </Typography>
                    <Typography
                      variant="body2"
                      title={item.name}
                      sx={{
                        fontWeight: isSelected ? 600 : 500,
                        minWidth: 0,
                      }}
                      color={isSelected ? 'primary.main' : 'text.primary'}
                      noWrap
                    >
                      {displayName}
                    </Typography>
                    {item.isGroup && (
                      <Typography
                        component="span"
                        variant="caption"
                        sx={{
                          px: 0.75,
                          py: 0.15,
                          borderRadius: 1,
                          bgcolor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.06)',
                          color: 'text.secondary',
                          fontSize: 11,
                          lineHeight: 1.3,
                          flexShrink: 0,
                        }}
                      >
                        策略
                      </Typography>
                    )}
                  </Box>
                  {(!item.isGroup || isSelected) && (
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        flexShrink: 0,
                      }}
                    >
                      {!item.isGroup && (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.65 }}>
                          <Box
                            sx={{
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              bgcolor: delayInfo.dot,
                            }}
                          />
                          <Typography
                            variant="caption"
                            sx={{
                              fontWeight: 600,
                              fontVariantNumeric: 'tabular-nums',
                              color: delayInfo.color,
                            }}
                          >
                            {delayInfo.text}
                          </Typography>
                        </Box>
                      )}
                      {isSelected && (
                        <CheckCircleRounded
                          sx={{ fontSize: 16, color: 'primary.main', flexShrink: 0 }}
                        />
                      )}
                    </Box>
                  )}
                </Box>
              )
            })
          )}
        </Box>
      </Box>
    </Box>
  )
}
