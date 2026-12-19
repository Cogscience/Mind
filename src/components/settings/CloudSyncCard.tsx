import {
  Check,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  Code2,
  Copy,
  KeyRound,
  RefreshCw,
  Smartphone,
} from 'lucide-react'
import { useState } from 'react'
import {
  SUPABASE_SCHEMA_SQL,
  decodeSyncBundle,
  encodeSyncBundle,
  isCloudSyncConfigured,
  pullFromCloud,
  pushToCloud,
  testCloudConnection,
  useCloudSyncStore,
} from '../../lib/cloudSync'
import { formatTimeFromISO } from '../../lib/date'
import { toast } from '../../store/ui'
import { Badge, Button, Card, CardHeader } from '../ui'
import { Field, TextInput } from '../ui/form'

export function CloudSyncCard({ embedded = false }: { embedded?: boolean }) {
  const config = useCloudSyncStore((s) => s.config)
  const status = useCloudSyncStore((s) => s.status)
  const lastSyncedAt = useCloudSyncStore((s) => s.lastSyncedAt)
  const lastError = useCloudSyncStore((s) => s.lastError)
  const setConfig = useCloudSyncStore((s) => s.setConfig)
  const clearConfig = useCloudSyncStore((s) => s.clearConfig)

  const [bundleInput, setBundleInput] = useState('')
  const [showSql, setShowSql] = useState(false)
  const [busy, setBusy] = useState(false)
  const [copiedSql, setCopiedSql] = useState(false)
  const [copiedBundle, setCopiedBundle] = useState(false)

  const configured = isCloudSyncConfigured(config)

  const handleTest = async () => {
    setBusy(true)
    const result = await testCloudConnection()
    setBusy(false)
    toast(result.message, result.ok ? 'success' : 'danger')
  }

  const handlePush = async () => {
    setBusy(true)
    const result = await pushToCloud()
    setBusy(false)
    toast(result.message, result.ok ? 'success' : 'danger')
  }

  const handlePull = async () => {
    setBusy(true)
    const result = await pullFromCloud(true)
    setBusy(false)
    toast(result.message, result.ok ? 'success' : 'danger')
  }

  const handleCopyBundle = async () => {
    if (!configured) {
      toast('请先填写完整的 Supabase 配置', 'warning')
      return
    }
    try {
      await navigator.clipboard.writeText(encodeSyncBundle(config))
      setCopiedBundle(true)
      toast('已复制手机配置口令，在手机端 Mind 设置页粘贴即可', 'success')
      window.setTimeout(() => setCopiedBundle(false), 2000)
    } catch {
      toast('复制失败，请手动复制', 'warning')
    }
  }

  const handleApplyBundle = () => {
    const decoded = decodeSyncBundle(bundleInput)
    if (!decoded) {
      toast('口令格式不正确，请粘贴完整的 MIND-SYNC:... 内容', 'danger')
      return
    }
    setConfig({ ...decoded, autoSync: true })
    setBundleInput('')
    toast('已导入云端同步配置，正在拉取云端数据…', 'success')
    void pullFromCloud(true).then((res) => {
      toast(res.message, res.ok ? 'success' : 'danger')
    })
  }

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL)
      setCopiedSql(true)
      toast('建表 SQL 已复制', 'success')
      window.setTimeout(() => setCopiedSql(false), 2000)
    } catch {
      toast('复制失败', 'warning')
    }
  }

  const content = (
    <>
      {!embedded ? (
        <CardHeader
          title="云端同步（电脑 + 手机 PWA 双向同步）"
          subtitle="基于你自己的 Supabase 免费数据库：电脑端 Mind.exe 与手机网页版填写同一组配置即可自动同步全部任务、计时、周总结与笔记本内容。"
          action={
            <Badge
              className={
                status === 'error'
                  ? 'border-danger-200 bg-danger-50 text-danger-600 dark:border-danger-900 dark:bg-danger-900/30 dark:text-danger-200'
                  : status === 'syncing'
                    ? 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-900/30 dark:text-accent-200'
                    : configured
                      ? 'border-mint-200 bg-mint-50 text-mint-700 dark:border-mint-800 dark:bg-mint-900/30 dark:text-mint-200'
                      : 'border-navy-100 bg-white text-navy-400 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-400'
              }
            >
              {status === 'syncing' ? (
                <RefreshCw size={11} className="animate-spin" />
              ) : configured ? (
                <Cloud size={11} />
              ) : (
                <CloudOff size={11} />
              )}
              {status === 'syncing'
                ? '正在同步…'
                : status === 'error'
                  ? '同步出错'
                  : configured
                    ? lastSyncedAt
                      ? `已同步 ${formatTimeFromISO(lastSyncedAt)}`
                      : '已配置'
                    : '未配置'}
            </Badge>
          }
        />
      ) : null}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Supabase Project URL">
          <TextInput
            value={config.url}
            onChange={(e) => setConfig({ url: e.target.value })}
            placeholder="https://xxxx.supabase.co"
          />
        </Field>
        <Field label="Supabase Anon Key">
          <TextInput
            type="password"
            value={config.anonKey}
            onChange={(e) => setConfig({ anonKey: e.target.value })}
            placeholder="eyJhbGciOi..."
          />
        </Field>
        <Field label="个人同步口令（自定义，两端保持一致）">
          <TextInput
            value={config.syncKey}
            onChange={(e) => setConfig({ syncKey: e.target.value })}
            placeholder="例如：my-mind-sync-2026"
          />
        </Field>
      </div>

      {lastError ? (
        <p className="mt-2 rounded-xl border border-danger-200 bg-danger-50/70 px-3 py-2 text-[12px] text-danger-600 dark:border-danger-900 dark:bg-danger-900/20 dark:text-danger-200">
          {lastError}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" size="sm" disabled={busy || !configured} onClick={handlePush}>
          <CloudUpload size={14} />
          上传到云端
        </Button>
        <Button size="sm" disabled={busy || !configured} onClick={handlePull}>
          <CloudDownload size={14} />
          从云端拉取
        </Button>
        <Button size="sm" disabled={busy || !configured} onClick={handleTest}>
          <RefreshCw size={14} />
          测试连接
        </Button>
        <Button
          variant={config.autoSync ? 'accent' : 'soft'}
          size="sm"
          onClick={() => setConfig({ autoSync: !config.autoSync })}
        >
          <Cloud size={14} />
          {config.autoSync ? '自动同步：开' : '自动同步：关'}
        </Button>
        <Button size="sm" disabled={!configured} onClick={handleCopyBundle}>
          {copiedBundle ? <Check size={14} /> : <Smartphone size={14} />}
          {copiedBundle ? '已复制口令' : '复制手机配置口令'}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setShowSql((v) => !v)}>
          <Code2 size={14} />
          {showSql ? '收起建表 SQL' : '查看建表 SQL'}
        </Button>
        {configured ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              clearConfig()
              toast('已清空本机云同步配置', 'info')
            }}
          >
            断开同步
          </Button>
        ) : null}
      </div>

      {/* 手机端快捷导入配置口令 */}
      <div className="mt-3 flex flex-col gap-2 rounded-xl border border-navy-100 bg-navy-50/40 p-3 dark:border-ink-800 dark:bg-ink-900/40 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-navy-600 dark:text-ink-300">
          <KeyRound size={14} className="shrink-0 text-accent-600 dark:text-accent-300" />
          <span>快捷导入配置口令：</span>
        </div>
        <TextInput
          value={bundleInput}
          onChange={(e) => setBundleInput(e.target.value)}
          placeholder="粘贴从电脑端复制的 MIND-SYNC:... 口令"
          className="flex-1"
        />
        <Button size="sm" disabled={!bundleInput.trim()} onClick={handleApplyBundle}>
          一键填入并拉取
        </Button>
      </div>

      {showSql ? (
        <div className="mt-3 rounded-xl border border-navy-100 bg-navy-50/50 p-3 dark:border-ink-800 dark:bg-ink-950/70">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-navy-700 dark:text-ink-200">
              在 Supabase 控制台 → SQL Editor 粘贴运行一次即可：
            </span>
            <Button size="xs" onClick={handleCopySql}>
              {copiedSql ? <Check size={12} /> : <Copy size={12} />}
              {copiedSql ? '已复制' : '复制 SQL'}
            </Button>
          </div>
          <pre className="overflow-x-auto rounded-lg bg-white p-3 font-mono text-[11.5px] leading-relaxed text-navy-700 dark:bg-ink-900 dark:text-ink-200">
            {SUPABASE_SCHEMA_SQL}
          </pre>
        </div>
      ) : null}
    </>
  )

  return embedded ? content : <Card className="xl:col-span-12">{content}</Card>
}
