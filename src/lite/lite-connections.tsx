import {
  CloseRounded,
  DeleteForeverRounded,
  PauseCircleOutlineRounded,
  PlayCircleOutlineRounded,
  SearchRounded,
} from '@mui/icons-material'
import {
  Box,
  Button,
  IconButton,
  InputAdornment,
  MenuItem,
  Select,
  TextField,
  Tooltip,
  Typography,
  alpha,
  useTheme,
} from '@mui/material'
import { useLockFn } from 'ahooks'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'
import { closeAllConnections, closeConnection } from 'tauri-plugin-mihomo-api'

import { useConnectionData } from '@/hooks/use-connection-data'
import { useVisibility } from '@/hooks/use-visibility'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import parseTraffic from '@/utils/parse-traffic'

type ConnStatusFilter = 'active' | 'closed'
type ConnRouteFilter = 'all' | 'proxy' | 'direct'
type ConnSortKey = 'traffic' | 'speed' | 'time'

function formatBytes(bytes: number) {
  const [val, unit] = parseTraffic(bytes || 0)
  return `${val} ${unit}`
}

function formatSpeed(bytes: number) {
  if (!bytes || bytes <= 0) return '0 B/s'
  const [val, unit] = parseTraffic(bytes)
  return `${val} ${unit}/s`
}

function getHostDisplay(item: IConnectionsItem) {
  const host =
    item.metadata.host ||
    item.metadata.destinationIP ||
    item.metadata.remoteDestination ||
    'unknown'
  const port = item.metadata.destinationPort
  return port ? `${host}:${port}` : host
}

function isDirectChain(chains: string[]) {
  if (!chains || chains.length === 0) return true
  const exit = chains[0]?.toUpperCase() || ''
  return exit === 'DIRECT' || exit === 'REJECT' || exit === 'REJECT-DROP'
}

export const LiteConnections = () => {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'
  const pageVisible = useVisibility()

  const [paused, setPaused] = useState(false)
  const [statusFilter, setStatusFilter] = useState<ConnStatusFilter>('active')
  const [routeFilter, setRouteFilter] = useState<ConnRouteFilter>('all')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<ConnSortKey>('traffic')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const {
    response: { data: connData },
    clearClosedConnections,
  } = useConnectionData({ enabled: pageVisible && !paused })

  const activeList = connData?.activeConnections ?? []
  const closedList = connData?.closedConnections ?? []
  const sourceList = statusFilter === 'active' ? activeList : closedList

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = sourceList.filter((item) => {
      const direct = isDirectChain(item.chains)
      if (routeFilter === 'proxy' && direct) return false
      if (routeFilter === 'direct' && !direct) return false
      if (q) {
        const hay = [
          item.metadata.host,
          item.metadata.destinationIP,
          item.metadata.remoteDestination,
          item.metadata.process,
          item.metadata.processPath,
          item.rule,
          item.rulePayload,
          ...(item.chains ?? []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'traffic') {
        return b.download + b.upload - (a.download + a.upload)
      }
      if (sortBy === 'speed') {
        return (
          (b.curDownload ?? 0) +
          (b.curUpload ?? 0) -
          ((a.curDownload ?? 0) + (a.curUpload ?? 0))
        )
      }
      return dayjs(b.start).valueOf() - dayjs(a.start).valueOf()
    })
  }, [sourceList, routeFilter, search, sortBy])

  const selectedConn = useMemo(
    () =>
      activeList.find((c) => c.id === selectedId) ??
      closedList.find((c) => c.id === selectedId) ??
      null,
    [activeList, closedList, selectedId],
  )

  const handleCloseAll = useLockFn(async () => {
    try {
      await mutate(() => closeAllConnections(), {
        id: 'close-all-connections',
        errorNotice: false,
      })
      setSelectedId(null)
      showNotice.success('已关闭全部活跃连接')
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleCloseOne = useLockFn(async (id: string) => {
    try {
      await closeConnection(id)
      if (selectedId === id) setSelectedId(null)
    } catch (err) {
      showNotice.error(err)
    }
  })

  const borderSubtle = isDark
    ? 'rgba(255,255,255,0.08)'
    : 'rgba(15,23,42,0.08)'
  const chipBg = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(241,245,249,0.9)'

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        bgcolor: isDark ? '#191a1d' : 'rgba(248,250,252,0.6)',
      }}
    >
      {/* Top KPI + Filter Toolbar */}
      <Box
        sx={{
          px: 2.5,
          pt: 1.75,
          pb: 1.5,
          bgcolor: 'background.paper',
          borderBottom: `1px solid ${borderSubtle}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 1.25,
          flexShrink: 0,
        }}
      >
        {/* Row 1: KPI Metrics + Actions */}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 1,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                px: 1.25,
                py: 0.5,
                borderRadius: 2,
                bgcolor: chipBg,
              }}
            >
              <Box
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: '#10b981',
                }}
              />
              <Typography variant="caption" color="text.secondary">
                活跃
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                {activeList.length}
              </Typography>
            </Box>

            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                px: 1.25,
                py: 0.5,
                borderRadius: 2,
                bgcolor: chipBg,
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: '#10b981', fontWeight: 700 }}
              >
                ↓
              </Typography>
              <Typography variant="caption" color="text.secondary">
                本次下载
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                {formatBytes(connData?.downloadTotal ?? 0)}
              </Typography>
            </Box>

            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.75,
                px: 1.25,
                py: 0.5,
                borderRadius: 2,
                bgcolor: chipBg,
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: '#3b82f6', fontWeight: 700 }}
              >
                ↑
              </Typography>
              <Typography variant="caption" color="text.secondary">
                本次上传
              </Typography>
              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                {formatBytes(connData?.uploadTotal ?? 0)}
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              color="inherit"
              startIcon={
                paused ? (
                  <PlayCircleOutlineRounded fontSize="small" />
                ) : (
                  <PauseCircleOutlineRounded fontSize="small" />
                )
              }
              onClick={() => setPaused((p) => !p)}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                fontSize: 12,
                fontWeight: 600,
                borderColor: borderSubtle,
                color: paused ? 'warning.main' : 'text.secondary',
              }}
            >
              {paused ? '已暂停刷新' : '实时更新中'}
            </Button>

            {statusFilter === 'closed' ? (
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                startIcon={<DeleteForeverRounded fontSize="small" />}
                disabled={closedList.length === 0}
                onClick={() => {
                  clearClosedConnections()
                  setSelectedId(null)
                }}
                sx={{
                  borderRadius: 2,
                  textTransform: 'none',
                  fontSize: 12,
                  fontWeight: 600,
                  borderColor: borderSubtle,
                  color: 'text.secondary',
                }}
              >
                清空已关闭
              </Button>
            ) : (
              <Button
                size="small"
                variant="outlined"
                color="error"
                disabled={activeList.length === 0}
                onClick={() => void handleCloseAll()}
                sx={{
                  borderRadius: 2,
                  textTransform: 'none',
                  fontSize: 12,
                  fontWeight: 600,
                  bgcolor: alpha(theme.palette.error.main, 0.06),
                }}
              >
                关闭全部
              </Button>
            )}
          </Box>
        </Box>

        {/* Row 2: Active/Closed + Route Filter + Search + Sort */}
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 1,
          }}
        >
          {/* Active / Closed */}
          <Box
            sx={{
              display: 'inline-flex',
              p: 0.4,
              borderRadius: 2,
              bgcolor: chipBg,
              gap: 0.25,
            }}
          >
            {(
              [
                { key: 'active', label: `活跃 (${activeList.length})` },
                { key: 'closed', label: `已关闭 (${closedList.length})` },
              ] as const
            ).map((opt) => {
              const active = statusFilter === opt.key
              return (
                <Button
                  key={opt.key}
                  size="small"
                  onClick={() => {
                    setStatusFilter(opt.key)
                    setSelectedId(null)
                  }}
                  sx={{
                    minWidth: 0,
                    px: 1.25,
                    py: 0.35,
                    borderRadius: 1.5,
                    fontSize: 12,
                    fontWeight: 600,
                    textTransform: 'none',
                    bgcolor: active ? 'background.paper' : 'transparent',
                    color: active ? 'primary.main' : 'text.secondary',
                    boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                  }}
                >
                  {opt.label}
                </Button>
              )
            })}
          </Box>

          {/* Route Quick Filter */}
          <Box
            sx={{
              display: 'inline-flex',
              borderRadius: 2,
              border: `1px solid ${borderSubtle}`,
              overflow: 'hidden',
            }}
          >
            {(
              [
                { key: 'all', label: '全部' },
                { key: 'proxy', label: '仅代理' },
                { key: 'direct', label: '仅直连' },
              ] as const
            ).map((opt, idx) => {
              const active = routeFilter === opt.key
              return (
                <Button
                  key={opt.key}
                  size="small"
                  onClick={() => setRouteFilter(opt.key)}
                  sx={{
                    minWidth: 0,
                    px: 1.25,
                    py: 0.45,
                    borderRadius: 0,
                    borderLeft: idx > 0 ? `1px solid ${borderSubtle}` : 'none',
                    fontSize: 12,
                    fontWeight: active ? 700 : 500,
                    textTransform: 'none',
                    bgcolor: active
                      ? alpha(theme.palette.primary.main, 0.12)
                      : 'transparent',
                    color: active ? 'primary.main' : 'text.secondary',
                  }}
                >
                  {opt.label}
                </Button>
              )
            })}
          </Box>

          {/* Search */}
          <TextField
            size="small"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索域名、进程、节点或规则..."
            sx={{
              flex: 1,
              minWidth: 180,
              '& .MuiOutlinedInput-root': {
                borderRadius: 2,
                fontSize: 12,
                height: 32,
              },
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRounded sx={{ fontSize: 16, color: 'text.disabled' }} />
                  </InputAdornment>
                ),
              },
            }}
          />

          {/* Sort */}
          <Select
            size="small"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as ConnSortKey)}
            sx={{
              height: 32,
              borderRadius: 2,
              fontSize: 12,
              minWidth: 112,
            }}
          >
            <MenuItem value="traffic" sx={{ fontSize: 12 }}>
              按累计流量
            </MenuItem>
            <MenuItem value="speed" sx={{ fontSize: 12 }}>
              按实时速度
            </MenuItem>
            <MenuItem value="time" sx={{ fontSize: 12 }}>
              按连接时间
            </MenuItem>
          </Select>
        </Box>
      </Box>

      {/* Main Content: Card List + Optional Side Detail Panel */}
      <Box sx={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        <Box
          sx={{
            flex: 1,
            overflowY: 'auto',
            p: 2,
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
          }}
        >
          {filteredList.length === 0 ? (
            <Box sx={{ py: 8, textAlign: 'center' }}>
              <Typography variant="body2" color="text.secondary">
                当前筛选条件下没有连接记录
              </Typography>
            </Box>
          ) : (
            filteredList.map((item) => {
              const selected = item.id === selectedId
              const direct = isDirectChain(item.chains)
              // mihomo chains are ordered from exit node [0] to entry group [n-1]
              const exitNode = item.chains?.[0] || 'DIRECT'
              const chainGroups =
                item.chains && item.chains.length > 1
                  ? [...item.chains].reverse().slice(0, -1).join(' → ')
                  : ''
              const downSpeed = item.curDownload ?? 0
              const upSpeed = item.curUpload ?? 0
              const isHot = downSpeed > 0 || upSpeed > 0
              const ruleText = item.rulePayload
                ? `${item.rule}, ${item.rulePayload}`
                : item.rule

              return (
                <Box
                  key={item.id}
                  onClick={() =>
                    setSelectedId((prev) => (prev === item.id ? null : item.id))
                  }
                  sx={{
                    px: 1.75,
                    py: 1.25,
                    borderRadius: 2.5,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1.5,
                    bgcolor: selected
                      ? alpha(theme.palette.primary.main, isDark ? 0.14 : 0.06)
                      : 'background.paper',
                    border: `1px solid ${
                      selected ? theme.palette.primary.main : borderSubtle
                    }`,
                    transition: 'border-color 0.15s, background-color 0.15s',
                    '&:hover': {
                      borderColor: selected
                        ? theme.palette.primary.main
                        : isDark
                          ? 'rgba(255,255,255,0.2)'
                          : 'rgba(15,23,42,0.2)',
                    },
                    '&:hover .conn-close-btn': {
                      opacity: 1,
                    },
                  }}
                >
                  {/* Left: Host + Network + Process/Rule/Time */}
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        minWidth: 0,
                      }}
                    >
                      <Typography
                        variant="body2"
                        noWrap
                        sx={{ fontWeight: 600, fontSize: 13 }}
                        title={getHostDisplay(item)}
                      >
                        {getHostDisplay(item)}
                      </Typography>
                      <Box
                        component="span"
                        sx={{
                          px: 0.75,
                          py: 0.15,
                          borderRadius: 1,
                          bgcolor: chipBg,
                          fontSize: 10,
                          fontWeight: 700,
                          color: 'text.secondary',
                          textTransform: 'uppercase',
                          flexShrink: 0,
                        }}
                      >
                        {item.metadata.network || 'TCP'}
                      </Box>
                    </Box>

                    <Typography
                      variant="caption"
                      color="text.secondary"
                      noWrap
                      sx={{ display: 'block', mt: 0.25, fontSize: 11 }}
                    >
                      {[
                        item.metadata.process ||
                          item.metadata.processPath ||
                          item.metadata.type,
                        ruleText,
                        item.start ? dayjs(item.start).fromNow() : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Typography>
                  </Box>

                  {/* Middle: Exit Node + Chain Prefix */}
                  <Box
                    sx={{
                      display: { xs: 'none', md: 'flex' },
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      flexShrink: 0,
                      maxWidth: 190,
                    }}
                  >
                    <Box
                      component="span"
                      sx={{
                        px: 1,
                        py: 0.25,
                        borderRadius: 1.5,
                        fontSize: 12,
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        bgcolor: direct
                          ? chipBg
                          : alpha(theme.palette.primary.main, 0.12),
                        color: direct ? 'text.secondary' : 'primary.main',
                      }}
                    >
                      {exitNode}
                    </Box>
                    {chainGroups && (
                      <Typography
                        variant="caption"
                        color="text.disabled"
                        noWrap
                        sx={{ fontSize: 10, mt: 0.25, maxWidth: '100%' }}
                      >
                        {chainGroups}
                      </Typography>
                    )}
                  </Box>

                  {/* Right: Speed + Cumulative Traffic */}
                  <Box
                    sx={{
                      textAlign: 'right',
                      flexShrink: 0,
                      width: 140,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <Typography
                      variant="caption"
                      sx={{
                        display: 'block',
                        fontWeight: 600,
                        color: isHot ? '#10b981' : 'text.disabled',
                      }}
                    >
                      ↓ {formatSpeed(downSpeed)}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block', fontSize: 11, mt: 0.2 }}
                    >
                      ↓ {formatBytes(item.download)} · ↑{' '}
                      {formatBytes(item.upload)}
                    </Typography>
                  </Box>

                  {/* Hover Close Button */}
                  {statusFilter === 'active' ? (
                    <Tooltip title="断开此连接">
                      <IconButton
                        size="small"
                        className="conn-close-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleCloseOne(item.id)
                        }}
                        sx={{
                          opacity: 0,
                          transition: 'opacity 0.15s',
                          color: 'text.disabled',
                          '&:hover': {
                            color: 'error.main',
                            bgcolor: alpha(theme.palette.error.main, 0.1),
                          },
                        }}
                      >
                        <CloseRounded sx={{ fontSize: 15 }} />
                      </IconButton>
                    </Tooltip>
                  ) : (
                    <Box sx={{ width: 26, flexShrink: 0 }} />
                  )}
                </Box>
              )
            })
          )}
        </Box>

        {/* Right Detail Panel */}
        {selectedConn && (
          <Box
            sx={{
              width: 280,
              flexShrink: 0,
              borderLeft: `1px solid ${borderSubtle}`,
              bgcolor: 'background.paper',
              p: 2,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  pb: 1,
                  borderBottom: `1px solid ${borderSubtle}`,
                }}
              >
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  连接详情
                </Typography>
                <IconButton size="small" onClick={() => setSelectedId(null)}>
                  <CloseRounded sx={{ fontSize: 15 }} />
                </IconButton>
              </Box>

              <Box>
                <Typography variant="caption" color="text.secondary">
                  目标主机
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ fontWeight: 600, wordBreak: 'break-all', fontSize: 12 }}
                >
                  {getHostDisplay(selectedConn)}
                </Typography>
              </Box>

              <Box>
                <Typography variant="caption" color="text.secondary">
                  完整链路
                </Typography>
                <Typography
                  variant="body2"
                  color="primary.main"
                  sx={{ fontWeight: 600, fontSize: 12 }}
                >
                  {[...(selectedConn.chains ?? [])].reverse().join(' → ')}
                </Typography>
              </Box>

              <Box>
                <Typography variant="caption" color="text.secondary">
                  命中规则
                </Typography>
                <Typography variant="body2" sx={{ fontSize: 12 }}>
                  {selectedConn.rulePayload
                    ? `${selectedConn.rule}, ${selectedConn.rulePayload}`
                    : selectedConn.rule}
                </Typography>
              </Box>

              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 1.25,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    进程
                  </Typography>
                  <Typography variant="body2" noWrap sx={{ fontSize: 12 }}>
                    {selectedConn.metadata.process ||
                      selectedConn.metadata.processPath ||
                      '-'}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    协议
                  </Typography>
                  <Typography variant="body2" sx={{ fontSize: 12 }}>
                    {selectedConn.metadata.network} / {selectedConn.metadata.type}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    累计下载
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ fontSize: 12, fontWeight: 600 }}
                  >
                    {formatBytes(selectedConn.download)}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    累计上传
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ fontSize: 12, fontWeight: 600 }}
                  >
                    {formatBytes(selectedConn.upload)}
                  </Typography>
                </Box>
              </Box>

              {selectedConn.metadata.sourceIP && (
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    来源地址
                  </Typography>
                  <Typography
                    variant="body2"
                    sx={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}
                  >
                    {selectedConn.metadata.sourceIP}:
                    {selectedConn.metadata.sourcePort}
                  </Typography>
                </Box>
              )}
            </Box>

            {statusFilter === 'active' && (
              <Button
                fullWidth
                size="small"
                color="error"
                variant="outlined"
                onClick={() => void handleCloseOne(selectedConn.id)}
                sx={{
                  mt: 2,
                  borderRadius: 2,
                  textTransform: 'none',
                  fontWeight: 600,
                }}
              >
                断开此连接
              </Button>
            )}
          </Box>
        )}
      </Box>
    </Box>
  )
}
