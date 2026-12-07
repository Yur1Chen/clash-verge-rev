import { ContentCopyRounded, SearchRounded } from '@mui/icons-material'
import {
  Box,
  Button,
  Chip,
  InputAdornment,
  TextField,
  Typography,
  alpha,
  useTheme,
} from '@mui/material'
import { useVirtualizer } from '@tanstack/react-virtual'
import { writeText } from '@tauri-apps/plugin-clipboard-manager'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Rule } from 'tauri-plugin-mihomo-api'

import { useVerge } from '@/hooks/use-verge'
import {
  useAppRefreshers,
  useClashConfigData,
  useProxiesData,
  useRulesData,
} from '@/providers/app-data-context'
import { showNotice } from '@/services/notice-service'

const RULE_TYPE_MAP: Record<string, string> = {
  Domain: 'DOMAIN',
  DomainSuffix: 'DOMAIN-SUFFIX',
  DomainKeyword: 'DOMAIN-KEYWORD',
  DomainRegex: 'DOMAIN-REGEX',
  GeoSite: 'GEOSITE',
  GeoIP: 'GEOIP',
  SrcGeoIP: 'SRC-GEOIP',
  IpCidr: 'IP-CIDR',
  IPCIDR: 'IP-CIDR',
  IpCidr6: 'IP-CIDR6',
  IPCIDR6: 'IP-CIDR6',
  IPSuffix: 'IP-SUFFIX',
  SrcIpCidr: 'SRC-IP-CIDR',
  SrcIPCIDR: 'SRC-IP-CIDR',
  SrcPort: 'SRC-PORT',
  DstPort: 'DST-PORT',
  InPort: 'IN-PORT',
  ProcessName: 'PROCESS-NAME',
  ProcessPath: 'PROCESS-PATH',
  RuleSet: 'RULE-SET',
  SubRules: 'SUB-RULE',
  Match: 'MATCH',
}

const getRawRuleType = (ruleType: Rule['type']): string =>
  typeof ruleType === 'string' ? ruleType : (ruleType?.Unknown ?? '')

const formatRuleType = (ruleType: Rule['type']): string => {
  const raw = getRawRuleType(ruleType)
  if (!raw) return ''
  if (RULE_TYPE_MAP[raw]) return RULE_TYPE_MAP[raw]
  if (raw.includes('-')) return raw.toUpperCase()
  return raw.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toUpperCase()
}

export const LiteRules = () => {
  const theme = useTheme()
  const isDark = theme.palette.mode === 'dark'
  const { rules = [] } = useRulesData()
  const { proxyView } = useProxiesData()
  const { clashConfig } = useClashConfigData()
  const { verge } = useVerge()
  const { refreshRules } = useAppRefreshers()

  const [search, setSearch] = useState('')
  const [targetFilter, setTargetFilter] = useState<string>('ALL')
  const scrollParentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    void refreshRules()
  }, [refreshRules])

  const topTargets = useMemo(() => {
    const counts = new Map<string, number>()
    for (const r of rules) {
      if (!r.proxy) continue
      counts.set(r.proxy, (counts.get(r.proxy) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([name]) => name)
  }, [rules])

  const normalizedDomain = useMemo(() => {
    const raw = search.trim().toLowerCase()
    if (!raw || !raw.includes('.')) return ''
    return raw.replace(/^https?:\/\//, '').split('/')[0].split(':')[0]
  }, [search])

  const domainMatchResult = useMemo(() => {
    if (!normalizedDomain) return null
    let firstOpaqueIdx = -1
    let matchFallbackIdx = -1

    for (let i = 0; i < rules.length; i += 1) {
      const r = rules[i]
      const type = formatRuleType(r.type)
      if (firstOpaqueIdx === -1 && (type === 'RULE-SET' || type === 'GEOSITE')) {
        firstOpaqueIdx = i
      }
      if (type === 'MATCH' && matchFallbackIdx === -1) {
        matchFallbackIdx = i
      }

      const payload = (r.payload ?? '').toLowerCase()
      const hit =
        (type === 'DOMAIN' && payload === normalizedDomain) ||
        (type === 'DOMAIN-SUFFIX' &&
          (normalizedDomain === payload || normalizedDomain.endsWith(`.${payload}`))) ||
        (type === 'DOMAIN-KEYWORD' && Boolean(payload) && normalizedDomain.includes(payload)) ||
        (type === 'DOMAIN-REGEX' &&
          Boolean(r.payload) &&
          (() => {
            try {
              return new RegExp(r.payload, 'i').test(normalizedDomain)
            } catch {
              return false
            }
          })())

      if (hit) {
        return {
          rule: r,
          precededByOpaque: firstOpaqueIdx !== -1 && i > firstOpaqueIdx,
        }
      }
    }

    if (matchFallbackIdx !== -1) {
      return {
        rule: rules[matchFallbackIdx],
        precededByOpaque: firstOpaqueIdx !== -1 && matchFallbackIdx > firstOpaqueIdx,
      }
    }
    return null
  }, [normalizedDomain, rules])

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rules.filter((r) => {
      if (targetFilter !== 'ALL' && r.proxy !== targetFilter) return false
      if (!q) return true
      const formattedType = formatRuleType(r.type).toLowerCase()
      const rawType = getRawRuleType(r.type).toLowerCase()
      return (
        (r.payload ?? '').toLowerCase().includes(q) ||
        (r.proxy ?? '').toLowerCase().includes(q) ||
        formattedType.includes(q) ||
        rawType.includes(q)
      )
    })
  }, [rules, search, targetFilter])

  const virtualizer = useVirtualizer({
    count: filteredRules.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => 44,
    overscan: 12,
  })

  const resolveGroupCurrent = (targetName: string) => {
    const group = proxyView?.groups.find((g) => g.name === targetName)
    return group?.now ? ` → ${group.now}` : ''
  }

  const handleCopyDiagnostic = async () => {
    const lines = [
      '[Clash Verge Lite 规则排查信息]',
      `当前模式: ${clashConfig?.mode ?? 'unknown'} | TUN: ${verge?.enable_tun_mode ? '开启' : '关闭'} | 系统代理: ${verge?.enable_system_proxy ? '开启' : '关闭'}`,
      `排查关键词: ${search.trim() || '(未输入)'}`,
    ]
    if (domainMatchResult && normalizedDomain) {
      const { rule, precededByOpaque } = domainMatchResult
      lines.push(
        `域名模拟命中: ${normalizedDomain} => ${formatRuleType(rule.type)},${rule.payload || '-'},${rule.proxy}${resolveGroupCurrent(rule.proxy)}${precededByOpaque ? ' (注意：前方存在 RULE-SET / GEOSITE，可能已提前命中)' : ''}`,
      )
    }
    if (proxyView?.groups?.length) {
      lines.push('当前策略组状态:')
      for (const g of proxyView.groups.filter((item) => !item.hidden).slice(0, 15)) {
        lines.push(`- ${g.name}: ${g.now || '未选择'}`)
      }
    }
    try {
      await writeText(lines.join('\n'))
      showNotice.success('已复制排查信息，可直接粘贴给 Agent')
    } catch (err) {
      showNotice.error(err)
    }
  }

  const borderSubtle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'
  const cardBg = isDark ? 'rgba(255,255,255,0.03)' : 'rgba(248,250,252,0.9)'
  const domainMatch = domainMatchResult?.rule ?? null
  const precededByOpaque = domainMatchResult?.precededByOpaque ?? false
  const matchedRuleType = domainMatch ? formatRuleType(domainMatch.type) : ''

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        p: 2.5,
        gap: 1.5,
        overflow: 'hidden',
      }}
    >
      {/* Search & Copy for Agent */}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <TextField
          size="small"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="输入域名或规则关键词排查（如 openai.com、DOMAIN-SUFFIX、apple）..."
          sx={{ flex: 1, minWidth: 220 }}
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
        <Button
          size="small"
          variant="outlined"
          startIcon={<ContentCopyRounded fontSize="small" />}
          onClick={() => void handleCopyDiagnostic()}
          sx={{ borderRadius: 2.5, textTransform: 'none', fontWeight: 600, flexShrink: 0 }}
        >
          复制排查信息给 Agent
        </Button>
      </Box>

      {/* Instant Domain Match Callout */}
      {domainMatch && normalizedDomain && (
        <Box
          sx={{
            px: 2,
            py: 1.25,
            borderRadius: 2.5,
            bgcolor: alpha(
              precededByOpaque
                ? theme.palette.warning.main
                : theme.palette.success.main,
              isDark ? 0.14 : 0.1,
            ),
            border: `1px solid ${alpha(
              precededByOpaque
                ? theme.palette.warning.main
                : theme.palette.success.main,
              0.3,
            )}`,
          }}
        >
          <Typography variant="body2" sx={{ fontSize: 13 }}>
            <strong>域名命中：</strong>
            <code>{normalizedDomain}</code> 匹配{' '}
            <code>
              {matchedRuleType}, {domainMatch.payload || '*'}
            </code>{' '}
            → 走 <strong>{domainMatch.proxy}</strong>
            {resolveGroupCurrent(domainMatch.proxy)}
          </Typography>
          {precededByOpaque && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.4 }}>
              提示：在该规则之前存在 RULE-SET / GEOSITE 规则集，前端无法展开远程规则集内部域名，实际路由可能已提前命中前置规则集。
            </Typography>
          )}
        </Box>
      )}

      {/* Target Group Filter Chips */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', flexShrink: 0 }}>
        <Chip
          size="small"
          label={`全部 (${rules.length})`}
          onClick={() => setTargetFilter('ALL')}
          color={targetFilter === 'ALL' ? 'primary' : 'default'}
          variant={targetFilter === 'ALL' ? 'filled' : 'outlined'}
          sx={{ fontWeight: 600, fontSize: 12 }}
        />
        {topTargets.map((target) => (
          <Chip
            key={target}
            size="small"
            label={target}
            onClick={() => setTargetFilter(target)}
            color={targetFilter === target ? 'primary' : 'default'}
            variant={targetFilter === target ? 'filled' : 'outlined'}
            sx={{ fontWeight: 500, fontSize: 12 }}
          />
        ))}
      </Box>

      {/* Virtualized Rules List */}
      <Box
        ref={scrollParentRef}
        sx={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          pr: 0.5,
        }}
      >
        {filteredRules.length === 0 ? (
          <Box sx={{ py: 8, textAlign: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              没有找到匹配的规则
            </Typography>
          </Box>
        ) : (
          <Box
            sx={{
              height: `${virtualizer.getTotalSize()}px`,
              width: '100%',
              position: 'relative',
            }}
          >
            {virtualizer.getVirtualItems().map((row) => {
              const r = filteredRules[row.index]
              const ruleTypeText = formatRuleType(r.type)
              const isDirect = r.proxy === 'DIRECT'
              const isReject = r.proxy === 'REJECT' || r.proxy === 'REJECT-DROP'
              return (
                <Box
                  key={row.key}
                  sx={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${row.size}px`,
                    transform: `translateY(${row.start}px)`,
                    pb: 0.75,
                  }}
                >
                  <Box
                    sx={{
                      height: '100%',
                      px: 1.5,
                      borderRadius: 2,
                      bgcolor: cardBg,
                      border: `1px solid ${borderSubtle}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1.5,
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
                      <Typography
                        variant="caption"
                        sx={{
                          px: 0.9,
                          py: 0.2,
                          borderRadius: 1,
                          bgcolor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
                          fontFamily: 'monospace',
                          fontSize: 11,
                          flexShrink: 0,
                        }}
                      >
                        {ruleTypeText}
                      </Typography>
                      <Typography
                        variant="body2"
                        noWrap
                        sx={{ fontFamily: 'monospace', fontSize: 12.5, userSelect: 'text' }}
                      >
                        {r.payload || '-'}
                      </Typography>
                    </Box>
                    <Typography
                      variant="caption"
                      sx={{
                        px: 1,
                        py: 0.25,
                        borderRadius: 1.5,
                        fontWeight: 600,
                        fontSize: 11.5,
                        flexShrink: 0,
                        bgcolor: isReject
                          ? alpha(theme.palette.error.main, 0.14)
                          : isDirect
                            ? alpha(theme.palette.success.main, 0.14)
                            : alpha(theme.palette.primary.main, 0.12),
                        color: isReject
                          ? 'error.main'
                          : isDirect
                            ? 'success.main'
                            : 'primary.main',
                      }}
                    >
                      {r.proxy}
                    </Typography>
                  </Box>
                </Box>
              )
            })}
          </Box>
        )}
      </Box>
    </Box>
  )
}
