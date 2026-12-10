export interface RegionInfo {
  key: string
  label: string
  flag: string
}

const REGION_RULES: Array<{
  key: string
  label: string
  flag: string
  pattern: RegExp
}> = [
  {
    key: 'HK',
    label: '香港',
    flag: '🇭🇰',
    pattern: /🇭🇰|香港|港[\s\-_0-9]|hong\s*kong|\bhk\b|hk[\s\-_0-9]/i,
  },
  {
    key: 'SG',
    label: '新加坡',
    flag: '🇸🇬',
    pattern: /🇸🇬|新加坡|狮城|坡县|singapore|\bsg\b|sg[\s\-_0-9]/i,
  },
  {
    key: 'JP',
    label: '日本',
    flag: '🇯🇵',
    pattern: /🇯🇵|日本|东京|大阪|埼玉|日[\s\-_0-9]|japan|tokyo|osaka|\bjp\b|jp[\s\-_0-9]/i,
  },
  {
    key: 'TW',
    label: '台湾',
    flag: '🇹🇼',
    pattern: /🇹🇼|台湾|台灣|台北|新北|彰化|台[\s\-_0-9]|taiwan|taipei|\btw\b|tw[\s\-_0-9]/i,
  },
  {
    key: 'US',
    label: '美国',
    flag: '🇺🇸',
    pattern:
      /🇺🇸|美国|美國|美西|美东|美中|美南|美北|美[\s\-_0-9]|洛杉矶|硅谷|圣何塞|西雅图|纽约|芝加哥|达拉斯|united\s*states|america|los\s*angeles|san\s*jose|seattle|\bus\b|us[\s\-_0-9]/i,
  },
  {
    key: 'KR',
    label: '韩国',
    flag: '🇰🇷',
    pattern: /🇰🇷|韩国|韓國|首尔|春川|韩[\s\-_0-9]|korea|seoul|\bkr\b|kr[\s\-_0-9]/i,
  },
  {
    key: 'UK',
    label: '英国',
    flag: '🇬🇧',
    pattern: /🇬🇧|英国|英國|伦敦|英[\s\-_0-9]|united\s*kingdom|britain|london|\buk\b|\bgb\b/i,
  },
  {
    key: 'DE',
    label: '德国',
    flag: '🇩🇪',
    pattern: /🇩🇪|德国|德國|法兰克福|德[\s\-_0-9]|germany|frankfurt|\bde\b|de[\s\-_0-9]/i,
  },
  {
    key: 'CA',
    label: '加拿大',
    flag: '🇨🇦',
    pattern: /🇨🇦|加拿大|多伦多|温哥华|canada|toronto|vancouver|\bca\b/i,
  },
  {
    key: 'AU',
    label: '澳大利亚',
    flag: '🇦🇺',
    pattern: /🇦🇺|澳大利亚|澳洲|悉尼|墨尔本|australia|sydney|\bau\b/i,
  },
  {
    key: 'FR',
    label: '法国',
    flag: '🇫🇷',
    pattern: /🇫🇷|法国|法國|巴黎|france|paris|\bfr\b/i,
  },
  {
    key: 'NL',
    label: '荷兰',
    flag: '🇳🇱',
    pattern: /🇳🇱|荷兰|荷蘭|阿姆斯特丹|netherlands|amsterdam|\bnl\b/i,
  },
  {
    key: 'ID',
    label: '印度尼西亚',
    flag: '🇮🇩',
    pattern: /🇮🇩|印度尼西亚|印尼|雅加达|indonesia|\bid\b/i,
  },
  {
    key: 'IN',
    label: '印度',
    flag: '🇮🇳',
    pattern: /🇮🇳|印度(?!尼西亚)|孟买|india|mumbai|\bin\b/i,
  },
  {
    key: 'MY',
    label: '马来西亚',
    flag: '🇲🇾',
    pattern: /🇲🇾|马来西亚|吉隆坡|malaysia|\bmy\b/i,
  },
  {
    key: 'TH',
    label: '泰国',
    flag: '🇹🇭',
    pattern: /🇹🇭|泰国|曼谷|thailand|bangkok|\bth\b/i,
  },
  {
    key: 'TR',
    label: '土耳其',
    flag: '🇹🇷',
    pattern: /🇹🇷|土耳其|伊斯坦布尔|turkey|\btr\b/i,
  },
]

const OTHER_REGION: RegionInfo = {
  key: 'OTHER',
  label: '其他',
  flag: '🌐',
}

export function detectNodeRegion(name: string): RegionInfo {
  for (const rule of REGION_RULES) {
    if (rule.pattern.test(name)) {
      return { key: rule.key, label: rule.label, flag: rule.flag }
    }
  }
  return OTHER_REGION
}

export function stripRegionFlags(name: string): string {
  const cleaned = name
    .replace(/[\u{1F1E6}-\u{1F1FF}]{2}/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return cleaned || name.trim()
}
