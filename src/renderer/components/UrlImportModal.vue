<script setup lang="ts">
import { computed, ref } from 'vue'
import { CheckCircle2, Globe, Link2, Loader2, X, AlertCircle } from 'lucide-vue-next'
import { extractUrlsFromText } from '@/core/metadataExtractor'

export interface UrlImportItemStatus {
  url: string
  status: 'pending' | 'downloading' | 'success' | 'error'
  message?: string
}

const props = defineProps<{
  visible: boolean
  importing: boolean
  results: UrlImportItemStatus[]
}>()

const emit = defineEmits<{
  close: []
  submit: [urls: string[]]
}>()

const rawText = ref('')
const detectedUrls = computed(() => extractUrlsFromText(rawText.value))

function handleStart() {
  if (detectedUrls.value.length === 0 || props.importing) return
  emit('submit', detectedUrls.value)
}

function handleClear() {
  rawText.value = ''
}
</script>

<template>
  <div v-if="visible" class="modal-backdrop" @click.self="!importing && emit('close')">
    <div class="modal-card url-modal">
      <div class="modal-header">
        <div class="modal-title">
          <span class="title-icon"><Link2 :size="17" /></span>
          <span>链接批量导入发票</span>
        </div>
        <button class="btn-icon" :disabled="importing" @click="emit('close')" title="关闭">
          <X :size="17" />
        </button>
      </div>

      <div class="modal-body">
        <div class="tip-banner">
          <Globe :size="15" />
          <span>
            支持直接粘贴 <strong>PDF / OFD / 图片直链</strong>，也可直接粘贴整段微信消息或邮件正文，票印通会自动提取其中所有下载链接并与本地发票混合排布。
          </span>
        </div>

        <div>
          <div class="label-row">
            <label class="field-label">粘贴发票链接或包含链接的文本</label>
            <button v-if="rawText && !importing" class="link-btn" @click="handleClear">清空</button>
          </div>
          <textarea
            v-model="rawText"
            class="text-area"
            rows="6"
            :disabled="importing"
            placeholder="例如：&#10;https://example.com/invoices/26312000000192837461.pdf&#10;https://example.com/invoices/26312000000188429015.ofd&#10;或直接粘贴多条包含发票链接的聊天记录…"
          />
          <div class="detected-meta">
            <span>已自动识别 <strong>{{ detectedUrls.length }}</strong> 条有效链接</span>
            <span class="muted">支持多条并发下载</span>
          </div>
        </div>

        <div v-if="results.length > 0" class="result-list">
          <div
            v-for="(item, idx) in results"
            :key="item.url + idx"
            class="result-row"
            :class="item.status"
          >
            <Loader2 v-if="item.status === 'downloading'" :size="15" class="spin icon-info" />
            <CheckCircle2 v-else-if="item.status === 'success'" :size="15" class="icon-ok" />
            <AlertCircle v-else-if="item.status === 'error'" :size="15" class="icon-err" />
            <div class="result-info">
              <div class="result-url" :title="item.url">{{ item.url }}</div>
              <div v-if="item.message" class="result-msg">{{ item.message }}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-outline" :disabled="importing" @click="emit('close')">取消</button>
        <button
          class="btn btn-primary"
          :disabled="importing || detectedUrls.length === 0"
          @click="handleStart"
        >
          <Loader2 v-if="importing" :size="15" class="spin" />
          <span>{{ importing ? '正在下载并解析…' : `导入 ${detectedUrls.length} 条链接` }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.url-modal {
  max-width: 600px;
}

.title-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--primary-soft);
  color: var(--primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.tip-banner {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--primary-soft);
  border: 1px solid var(--primary-border);
  color: #1e3a5f;
  font-size: 12.5px;
  line-height: 1.55;
}

.tip-banner svg {
  flex-shrink: 0;
  margin-top: 2px;
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.link-btn {
  font-size: 12px;
  color: var(--text-muted);
  margin-bottom: 6px;
}
.link-btn:hover {
  color: var(--danger);
}

.detected-meta {
  margin-top: 7px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-secondary);
}

.detected-meta strong {
  color: var(--primary);
}

.muted {
  color: var(--text-muted);
}

.result-list {
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: var(--bg-subtle);
  max-height: 210px;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.result-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid var(--border-color);
}

.result-row.error {
  border-color: #fecaca;
  background: #fef2f2;
}

.result-row.success {
  border-color: #a7f3d0;
  background: #f0fdf4;
}

.result-info {
  min-width: 0;
  flex: 1;
}

.result-url {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.result-msg {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--text-secondary);
}

.icon-info { color: var(--primary); margin-top: 1px; }
.icon-ok { color: var(--success); margin-top: 1px; }
.icon-err { color: var(--danger); margin-top: 1px; }
</style>
