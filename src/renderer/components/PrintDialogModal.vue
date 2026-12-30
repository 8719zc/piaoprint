<script setup lang="ts">
import { ref, watch } from 'vue'
import { Loader2, Printer, RefreshCw, X } from 'lucide-vue-next'
import type { PrintPreferences, PrinterDevice } from '@shared/types'

const props = defineProps<{
  visible: boolean
  printers: PrinterDevice[]
  loadingPrinters: boolean
  printing: boolean
  pageCount: number
  paperLabel: string
  savedPrefs: PrintPreferences
}>()

const emit = defineEmits<{
  close: []
  refreshPrinters: []
  updatePrefs: [prefs: PrintPreferences]
  confirm: [options: PrintPreferences]
}>()

const selectedPrinter = ref('')
const copies = ref(1)
const color = ref(true)
const silent = ref(false)

function emitCurrentPrefs() {
  emit('updatePrefs', {
    deviceName: selectedPrinter.value,
    copies: Math.max(1, Math.min(99, copies.value || 1)),
    color: color.value,
    silent: silent.value,
  })
}

watch(
  () => [props.visible, props.printers, props.savedPrefs] as const,
  ([vis, list, saved]) => {
    if (!vis) return
    copies.value = saved.copies
    color.value = saved.color
    silent.value = saved.silent

    if (list.length > 0) {
      const matched = saved.deviceName && list.find((p) => p.name === saved.deviceName)
      if (matched) {
        selectedPrinter.value = matched.name
      } else {
        const def = list.find((p) => p.isDefault) || list[0]
        selectedPrinter.value = def.name
      }
    } else {
      selectedPrinter.value = saved.deviceName || ''
    }
  },
  { immediate: true },
)

watch([selectedPrinter, copies, color, silent], () => {
  if (props.visible) {
    emitCurrentPrefs()
  }
})

function submitPrint() {
  const payload: PrintPreferences = {
    deviceName: selectedPrinter.value,
    copies: Math.max(1, Math.min(99, copies.value || 1)),
    color: color.value,
    silent: silent.value,
  }
  emit('updatePrefs', payload)
  emit('confirm', payload)
}
</script>

<template>
  <div v-if="visible" class="modal-backdrop" @click.self="!printing && emit('close')">
    <div class="modal-card print-modal">
      <div class="modal-header">
        <div class="modal-title">
          <span class="title-icon"><Printer :size="17" /></span>
          <span>批量打印确认</span>
        </div>
        <button class="btn-icon" :disabled="printing" @click="emit('close')">
          <X :size="17" />
        </button>
      </div>

      <div class="modal-body">
        <div class="summary-strip">
          <div>
            <span class="strip-label">打印页数</span>
            <strong>共 {{ pageCount }} 页</strong>
          </div>
          <div class="divider" />
          <div>
            <span class="strip-label">纸张规格</span>
            <strong>{{ paperLabel }}</strong>
          </div>
        </div>

        <div>
          <div class="row-between">
            <label class="field-label">目标打印机</label>
            <button class="refresh-btn" :disabled="loadingPrinters" @click="emit('refreshPrinters')">
              <RefreshCw :size="12" :class="{ spin: loadingPrinters }" />
              <span>刷新列表</span>
            </button>
          </div>
          <select v-model="selectedPrinter" class="select-input" :disabled="printing">
            <option v-if="printers.length === 0" value="">系统默认打印机（打开系统打印窗口选择）</option>
            <option v-for="p in printers" :key="p.name" :value="p.name">
              {{ p.displayName }}{{ p.isDefault ? '（默认）' : '' }}
            </option>
          </select>
        </div>

        <div class="grid-2">
          <div>
            <label class="field-label">打印份数</label>
            <input v-model.number="copies" type="number" min="1" max="99" class="text-input" :disabled="printing" />
          </div>
          <div>
            <label class="field-label">输出色彩</label>
            <div class="seg-group">
              <button :class="{ active: color }" @click="color = true">彩色</button>
              <button :class="{ active: !color }" @click="color = false">黑白省墨</button>
            </div>
          </div>
        </div>

        <label class="silent-box">
          <div>
            <div class="silent-title">静默直打（跳过系统打印弹窗）</div>
            <div class="silent-desc">直接下发到上方选定打印机，适合高频批量报销打印</div>
          </div>
          <button type="button" class="switch" :class="{ active: silent }" @click="silent = !silent" />
        </label>
      </div>

      <div class="modal-footer">
        <button class="btn btn-outline" :disabled="printing" @click="emit('close')">取消</button>
        <button class="btn btn-accent" :disabled="printing || pageCount === 0" @click="submitPrint">
          <Loader2 v-if="printing" :size="15" class="spin" />
          <Printer v-else :size="15" />
          <span>{{ printing ? '正在渲染并下发打印…' : '立即打印' }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.print-modal {
  max-width: 470px;
}

.title-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.summary-strip {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
}

.strip-label {
  display: block;
  font-size: 11.5px;
  color: var(--text-muted);
  margin-bottom: 2px;
}

.summary-strip strong {
  font-size: 14px;
  color: var(--text-primary);
}

.divider {
  width: 1px;
  height: 28px;
  background: var(--border-color);
}

.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--primary);
  margin-bottom: 6px;
}

.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.seg-group {
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 2px;
  height: 36px;
}

.seg-group button {
  border-radius: 6px;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.seg-group button.active {
  background: #ffffff;
  color: var(--primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.silent-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 11px 13px;
  border-radius: 10px;
  border: 1px solid var(--border-color);
  background: var(--bg-subtle);
  cursor: pointer;
}

.silent-title {
  font-weight: 500;
  color: var(--text-primary);
  font-size: 13px;
}

.silent-desc {
  font-size: 11.5px;
  color: var(--text-muted);
  margin-top: 2px;
}
</style>
