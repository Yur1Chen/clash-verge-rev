import {
  AddRounded,
  DeleteOutlineRounded,
  DownloadRounded,
  RefreshRounded,
  UploadFileRounded,
} from '@mui/icons-material'
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  LinearProgress,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material'
import { ask, open as openDialog, save as saveDialog } from '@tauri-apps/plugin-dialog'
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs'
import { useLockFn } from 'ahooks'
import dayjs from 'dayjs'
import { useMemo, useState } from 'react'

import { useProfiles } from '@/hooks/use-profiles'
import { useAppRefreshers } from '@/providers/app-data-context'
import type { ProfileCreate } from '@/services/bindings'
import {
  createProfile,
  deleteProfile,
  enhanceProfiles,
  getRuntimeYaml,
  importProfile,
  readProfileFile,
  updateProfile,
} from '@/services/cmds'
import { mutate } from '@/services/mutate'
import { showNotice } from '@/services/notice-service'
import parseTraffic from '@/utils/parse-traffic'

function formatBytes(bytes: number) {
  const [val, unit] = parseTraffic(bytes)
  return `${val} ${unit}`
}

export const LiteProfiles = () => {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'
  const { profiles, current, patchProfiles, mutateProfiles } = useProfiles()
  const { refreshAll } = useAppRefreshers()

  const [url, setUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [updatingUid, setUpdatingUid] = useState<string | null>(null)
  const [updatingAll, setUpdatingAll] = useState(false)

  const items = useMemo(() => {
    const raw = profiles?.items ?? []
    return raw.filter((i): i is IProfileItem => Boolean(i?.uid && (i.type === 'remote' || i.type === 'local')))
  }, [profiles?.items])

  const handleImportUrl = useLockFn(async () => {
    const trimmed = url.trim()
    if (!trimmed) {
      showNotice.info('请先粘贴订阅链接')
      return
    }
    setImporting(true)
    try {
      await importProfile(trimmed)
      setUrl('')
      await mutateProfiles()
      await refreshAll()
      showNotice.success('订阅导入成功')
    } catch (err) {
      showNotice.error(err)
    } finally {
      setImporting(false)
    }
  })

  const handleSelectProfile = useLockFn(async (uid: string) => {
    if (profiles?.current === uid) return
    try {
      await patchProfiles({ current: uid })
      await refreshAll()
      showNotice.success('已切换订阅')
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleUpdateOne = useLockFn(async (uid: string) => {
    setUpdatingUid(uid)
    try {
      await updateProfile(uid)
      await mutateProfiles()
      await refreshAll()
      showNotice.success('订阅更新成功')
    } catch (err) {
      showNotice.error(err)
    } finally {
      setUpdatingUid(null)
    }
  })

  const handleUpdateAll = useLockFn(async () => {
    const remoteItems = items.filter((i) => i.type === 'remote' && i.uid)
    if (remoteItems.length === 0) return
    setUpdatingAll(true)
    try {
      const WORKER_LIMIT = 8
      let okCount = 0
      let failCount = 0
      for (let i = 0; i < remoteItems.length; i += WORKER_LIMIT) {
        const batch = remoteItems.slice(i, i + WORKER_LIMIT)
        const results = await Promise.allSettled(
          batch.map((item) => updateProfile(item.uid!)),
        )
        for (const r of results) {
          if (r.status === 'fulfilled') okCount += 1
          else failCount += 1
        }
      }
      await mutateProfiles()
      await refreshAll()
      if (failCount === 0) {
        showNotice.success('全部订阅已更新')
      } else if (okCount > 0) {
        showNotice.warning(`已更新 ${okCount} 个订阅，${failCount} 个更新失败`)
      } else {
        showNotice.error('全部订阅更新失败，请检查网络或订阅链接')
      }
    } catch (err) {
      showNotice.error(err)
    } finally {
      setUpdatingAll(false)
    }
  })

  const handleDelete = useLockFn(async (uid: string, name?: string | null) => {
    const confirmed = await ask(
      `确定要删除订阅「${name || '未命名订阅'}」吗？此操作无法撤销。`,
      {
        title: '删除订阅',
        kind: 'warning',
        okLabel: '删除',
        cancelLabel: '取消',
      },
    )
    if (!confirmed) return
    try {
      await mutate(() => deleteProfile(uid), {
        id: `delete-profile:${uid}`,
        errorNotice: false,
      })
      await mutateProfiles()
      showNotice.success('已删除订阅')
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleExportYaml = useLockFn(async () => {
    try {
      const content = current?.uid
        ? await readProfileFile(current.uid)
        : await getRuntimeYaml()
      const filePath = await saveDialog({
        defaultPath: `${current?.name || 'clash-verge-profile'}.yaml`,
        filters: [{ name: 'YAML 配置文件', extensions: ['yaml', 'yml'] }],
      })
      if (!filePath) return
      await writeTextFile(filePath, content)
      showNotice.success('配置已导出，可直接发给 Agent 修改')
    } catch (err) {
      showNotice.error(err)
    }
  })

  const handleImportYaml = useLockFn(async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: 'YAML 配置文件', extensions: ['yaml', 'yml'] }],
      })
      if (!selected || typeof selected !== 'string') return
      const content = await readTextFile(selected)
      const fileName = selected.split(/\/|\\/).pop()?.replace(/\.(yaml|yml)$/i, '') || '导入的配置'
      const item: ProfileCreate = {
        type: 'local',
        name: fileName,
        desc: '本地 YAML 导入',
        url: '',
        option: {
          with_proxy: false,
          self_proxy: false,
        },
      }
      await mutate(() => createProfile(item, content), {
        id: 'create-profile',
        errorNotice: false,
        revalidate: [['getProfiles']],
      })
      await mutate(() => enhanceProfiles(), {
        id: 'enhance-profiles',
        errorNotice: false,
      })
      await mutateProfiles()
      await refreshAll()
      showNotice.success(`已导入配置：${fileName}`)
    } catch (err) {
      showNotice.error(err)
    }
  })

  const borderSubtle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'
  const cardBg = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(248,250,252,0.9)'

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        p: 2.5,
        display: 'flex',
        flexDirection: 'column',
        gap: 2.5,
      }}
    >
      {/* Top Action Row: Paste URL + YAML Import/Export for Agent */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '2fr 1fr' },
          gap: 1.5,
        }}
      >
        <Box
          sx={{
            p: 2,
            borderRadius: 3,
            bgcolor: cardBg,
            border: `1px solid ${borderSubtle}`,
            display: 'flex',
            flexDirection: 'column',
            gap: 1.25,
          }}
        >
          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
            添加订阅链接
          </Typography>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <TextField
              size="small"
              fullWidth
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleImportUrl()
              }}
              placeholder="粘贴机场订阅链接 (https://...)"
              slotProps={{ input: { sx: { borderRadius: 2, fontSize: 13 } } }}
            />
            <Button
              variant="contained"
              disableElevation
              disabled={importing}
              startIcon={
                importing ? <CircularProgress size={14} color="inherit" /> : <AddRounded />
              }
              onClick={() => void handleImportUrl()}
              sx={{ borderRadius: 2, px: 2.5, textTransform: 'none', fontWeight: 600, flexShrink: 0 }}
            >
              添加
            </Button>
          </Box>
        </Box>

        <Box
          sx={{
            p: 2,
            borderRadius: 3,
            bgcolor: alpha(theme.palette.primary.main, isDark ? 0.12 : 0.06),
            border: `1px solid ${alpha(theme.palette.primary.main, 0.25)}`,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            gap: 1.25,
          }}
        >
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }} color="primary.main">
              YAML 导入 / 导出
            </Typography>
            <Typography variant="caption" color="text.secondary">
              导出配置发给 Agent 改完再导回
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 1 }}>
            <Button
              size="small"
              fullWidth
              variant="outlined"
              startIcon={<DownloadRounded fontSize="small" />}
              onClick={() => void handleExportYaml()}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              导出
            </Button>
            <Button
              size="small"
              fullWidth
              variant="contained"
              disableElevation
              startIcon={<UploadFileRounded fontSize="small" />}
              onClick={() => void handleImportYaml()}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600 }}
            >
              导入
            </Button>
          </Box>
        </Box>
      </Box>

      {/* Subscription List */}
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
          <Typography variant="subtitle2" color="text.secondary" sx={{ fontWeight: 700 }}>
            我的订阅 ({items.length})
          </Typography>
          <Button
            size="small"
            disabled={updatingAll}
            startIcon={
              updatingAll ? <CircularProgress size={14} /> : <RefreshRounded fontSize="small" />
            }
            onClick={() => void handleUpdateAll()}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            全部更新
          </Button>
        </Box>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
            gap: 1.5,
          }}
        >
          {items.map((item) => {
            const uid = item.uid!
            const isActive = profiles?.current === uid
            const extra = item.extra
            const used = extra ? extra.upload + extra.download : 0
            const total = extra?.total || 0
            const pct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0
            const expireText = extra?.expire
              ? dayjs.unix(extra.expire).format('YYYY-MM-DD')
              : '长期有效'
            const updatedText = item.updated
              ? dayjs.unix(item.updated).fromNow()
              : '未更新'

            return (
              <Box
                key={uid}
                onClick={() => void handleSelectProfile(uid)}
                sx={{
                  p: 2,
                  borderRadius: 3,
                  border: '1px solid',
                  borderColor: isActive ? theme.palette.primary.main : borderSubtle,
                  bgcolor: isActive
                    ? alpha(theme.palette.primary.main, isDark ? 0.14 : 0.06)
                    : cardBg,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 1.5,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1 }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700 }} noWrap>
                        {item.name || '未命名订阅'}
                      </Typography>
                      {isActive && (
                        <Typography
                          variant="caption"
                          sx={{
                            px: 0.9,
                            py: 0.15,
                            borderRadius: 1,
                            bgcolor: 'primary.main',
                            color: '#fff',
                            fontWeight: 600,
                            fontSize: 11,
                            flexShrink: 0,
                          }}
                        >
                          使用中
                        </Typography>
                      )}
                    </Box>
                    <Typography variant="caption" color="text.secondary">
                      {item.type === 'local' ? '本地配置' : `更新于 ${updatedText}`}
                    </Typography>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                    {item.type === 'remote' && (
                      <Button
                        size="small"
                        variant="outlined"
                        disabled={updatingUid === uid}
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleUpdateOne(uid)
                        }}
                        sx={{ minWidth: 0, px: 1.25, py: 0.35, borderRadius: 1.5, fontSize: 12 }}
                      >
                        {updatingUid === uid ? '更新中' : '更新'}
                      </Button>
                    )}
                    {items.length > 1 && (
                      <IconButton
                        size="small"
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleDelete(uid, item.name)
                        }}
                        sx={{ color: 'text.secondary', '&:hover': { color: 'error.main' } }}
                      >
                        <DeleteOutlineRounded fontSize="small" />
                      </IconButton>
                    )}
                  </Box>
                </Box>

                {total > 0 && (
                  <Box>
                    <LinearProgress
                      variant="determinate"
                      value={pct}
                      sx={{ height: 6, borderRadius: 3, mb: 0.75 }}
                    />
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography variant="caption" color="text.secondary">
                        已用 {formatBytes(used)} / {formatBytes(total)}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        到期：{expireText}
                      </Typography>
                    </Box>
                  </Box>
                )}
              </Box>
            )
          })}
        </Box>
      </Box>
    </Box>
  )
}
