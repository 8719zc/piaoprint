<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  AlertTriangle,
  ArrowUpDown,
  CheckSquare,
  Crop,
  FileEdit,
  FilePlus2,
  Globe,
  GripVertical,
  HardDrive,
  RotateCw,
  Search,
  Square,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from 'lucide-vue-next'
import type { InvoiceItem } from '@shared/types'
import { formatCurrency } from '@/core/layoutEngine'
import { getCategoryLabel } from '@/core/metadataExtractor'

export type QueueSortKey = 'date_asc' | 'amount_desc' | 'category'
type FilterMode = 'all' | 'missing_amount' | 'duplicate'

const props = defineProps<{
  items: InvoiceItem[]
  selectedCount: number
  duplicateCount: number
}>()

const emit = defineEmits<{
  toggleSelect: [id: string]
  toggleSelectAll: []
  rotate: [id: string]
  edit: [item: InvoiceItem]
  remove: [id: string]
  removeDuplicates: []
  clearAll: []
  reorder: [fromIndex: number, toIndex: number]
  sortBy: [key: QueueSortKey]
  pickLocal: []
  dropLocalFiles: [files: File[]]
}>()

const dragIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)
const dropZoneActive = ref(false)
const searchQuery = ref('')
const filterMode = ref<FilterMode>('all')

const allSelected = computed(() => props.items.length > 0 && props.selectedCount === props.items.length)
const localCount = computed(() => props.items.filter((i) => i.sourceType === 'local').length)
const urlCount = computed(() => props.items.filter((i) => i.sourceType === 'url').length)
const missingAmountCount = computed(() => props.items.filter((i) => i.metadata.amount === null).length)

const isFiltered = computed(() => Boolean(searchQuery.value.trim()) || filterMode.value !== 'all')

const displayedEntries = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return props.items
    .map((item, originalIndex) => ({ item, originalIndex }))
    .filter(({ item }) => {
      if (filterMode.value === 'missing_amount' && item.metadata.amount !== null) return false
      if (filterMode.value === 'duplicate' && item.duplicateStatus === 'none') return false
      if (q) {
        const hay = [
          item.name,
          item.metadata.sellerName,
          item.metadata.invoiceNumber,
          item.metadata.issueDate,
          item.metadata.amount !== null ? String(item.metadata.amount) : '',
          getCategoryLabel(item.metadata.category),
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
})

function onDragStart(originalIdx: number, ev: DragEvent) {
  if (isFiltered.value) return
  dragIndex.value = originalIdx
  if (ev.dataTransfer) {
    ev.dataTransfer.effectAllowed = 'move'
    ev.dataTransfer.setData('text/plain', String(originalIdx))
  }
}

function onDragOver(originalIdx: number, ev: DragEvent) {
  if (isFiltered.value) return
  ev.preventDefault()
  if (dragIndex.value === null || dragIndex.value === originalIdx) return
  dragOverIndex.value = originalIdx
}

function onDrop(originalIdx: number, ev: DragEvent) {
  if (isFiltered.value) return
  ev.preventDefault()
  if (dragIndex.value !== null && dragIndex.value !== originalIdx) {
    emit('reorder', dragIndex.value, originalIdx)
  }
  dragIndex.value = null
  dragOverIndex.value = null
}

function onDragEnd() {
  dragIndex.value = null
  dragOverIndex.value = null
}

function onLocalZoneDragOver(ev: DragEvent) {
  if (ev.dataTransfer?.types?.includes('Files')) {
    ev.preventDefault()
    ev.stopPropagation()
    dropZoneActive.value = true
  }
}

function onLocalZoneDragLeave(ev: DragEvent) {
  if ((ev.currentTarget as HTMLElement)?.contains(ev.relatedTarget as Node)) return
  dropZoneActive.value = false
}

function onLocalZoneDrop(ev: DragEvent) {
  dropZoneActive.value = false
  if (!ev.dataTransfer?.files?.length) return
  ev.preventDefault()
  ev.stopPropagation()
  emit('dropLocalFiles', Array.from(ev.dataTransfer.files))
}

function onSortSelect(ev: Event) {
  const select = ev.target as HTMLSelectElement
  const val = select.value as QueueSortKey | ''
  if (val) {
    emit('sortBy', val)
    select.value = ''
  }
}
</script>

<template>
  <aside class="queue-panel">
    <div class="panel-header">
      <div class="header-top">
        <div class="panel-title">
          <span>发票队列</span>
          <span class="count-badge">{{ items.length }}</span>
        </div>
        <div class="header-actions" v-if="items.length > 0">
          <button
            class="mini-action"
            @click="emit('toggleSelectAll')"
            :title="allSelected ? '取消全选' : '全选'"
          >
            <CheckSquare v-if="allSelected" :size="14" />
            <Square v-else :size="14" />
            <span>{{ allSelected ? '全不选' : '全选' }}</span>
          </button>
          <button class="mini-action danger" @click="emit('clearAll')" title="清空队列">
            <Trash2 :size="13" />
          </button>
        </div>
      </div>

      <div v-if="items.length > 0" class="source-summary">
        <span>本地 {{ localCount }}</span>
        <span class="dot">·</span>
        <span>链接 {{ urlCount }}</span>
        <span class="dot">·</span>
        <span>点缩略图可看原图/裁切</span>
      </div>

      <!-- 搜索、一键排序与快速核对筛选 -->
      <div v-if="items.length > 0" class="queue-tools">
        <div class="search-sort-row">
          <div class="search-box">
            <Search :size="13" class="search-icon" />
            <input
              v-model="searchQuery"
              class="search-input"
              placeholder="搜销方 / 票号 / 金额…"
            />
            <button v-if="searchQuery" class="search-clear" @click="searchQuery = ''">
              <X :size="12" />
            </button>
          </div>
          <label class="sort-wrap" title="一键重排发票打印顺序">
            <ArrowUpDown :size="12" />
            <select class="sort-select" @change="onSortSelect">
              <option value="">排序</option>
              <option value="date_asc">按日期</option>
              <option value="amount_desc">按金额</option>
              <option value="category">按票种</option>
            </select>
          </label>
        </div>

        <div class="filter-pills">
          <button
            class="filter-pill"
            :class="{ active: filterMode === 'all' }"
            @click="filterMode = 'all'"
          >
            全部 ({{ items.length }})
          </button>
          <button
            class="filter-pill"
            :class="{ active: filterMode === 'missing_amount', warn: missingAmountCount > 0 }"
            @click="filterMode = 'missing_amount'"
          >
            待补金额 ({{ missingAmountCount }})
          </button>
          <button
            v-if="duplicateCount > 0 || filterMode === 'duplicate'"
            class="filter-pill"
            :class="{ active: filterMode === 'duplicate', warn: duplicateCount > 0 }"
            @click="filterMode = 'duplicate'"
          >
            重复 ({{ duplicateCount }})
          </button>
        </div>
      </div>

      <div v-if="duplicateCount > 0" class="dup-alert">
        <div class="dup-alert-text">
          <AlertTriangle :size="14" />
          <span>检测到 {{ duplicateCount }} 张疑似重复发票</span>
        </div>
        <button class="dup-clean-btn" @click="emit('removeDuplicates')">一键去重</button>
      </div>
    </div>

    <div class="queue-list">
      <div v-if="items.length === 0" class="queue-empty">
        <div class="empty-hint-title">暂无待打印发票</div>
        <p class="empty-hint-sub">
          支持下方拖拽 / 手动上传本地发票，按 <strong>Ctrl + V</strong> 粘贴截图或链接，或点击顶部「链接导入」。
        </p>
      </div>

      <div v-else-if="displayedEntries.length === 0" class="queue-empty">
        <div class="empty-hint-title">没有匹配的发票</div>
        <button class="reset-filter-btn" @click="searchQuery = ''; filterMode = 'all'">
          查看全部 {{ items.length }} 张
        </button>
      </div>

      <div
        v-for="{ item, originalIndex } in displayedEntries"
        :key="item.id"
        class="invoice-card"
        :class="{
          unselected: !item.selected,
          duplicate: item.duplicateStatus !== 'none',
          dragging: dragIndex === originalIndex,
          'drag-over': dragOverIndex === originalIndex,
        }"
        :draggable="!isFiltered"
        @dragstart="onDragStart(originalIndex, $event)"
        @dragover="onDragOver(originalIndex, $event)"
        @drop="onDrop(originalIndex, $event)"
        @dragend="onDragEnd"
      >
        <div class="card-left">
          <span
            class="drag-handle"
            :class="{ disabled: isFiltered }"
            :title="isFiltered ? '筛选状态下暂不支持拖拽排序' : '拖拽调整打印顺序'"
          >
            <GripVertical :size="14" />
          </span>
          <button
            class="check-btn"
            :class="{ checked: item.selected }"
            @click="emit('toggleSelect', item.id)"
            :title="item.selected ? '取消打印此票' : '勾选参与打印'"
          >
            <CheckSquare v-if="item.selected" :size="16" />
            <Square v-else :size="16" />
          </button>

          <button
            class="thumb-wrap"
            @click="emit('edit', item)"
            title="点击查看大图原票并微调裁剪框"
          >
            <img
              :src="item.thumbDataUrl"
              :alt="item.name"
              :style="{ transform: `rotate(${item.rotation}deg)` }"
            />
            <span class="index-tag">{{ originalIndex + 1 }}</span>
            <span v-if="item.rotation !== 0" class="rot-tag">{{ item.rotation }}°</span>
          </button>
        </div>

        <div class="card-body">
          <div class="card-row-1">
            <div class="inv-name" :title="item.metadata.sellerName || item.name">
              {{ item.metadata.sellerName || item.name }}
            </div>
            <div class="inv-amount" :class="{ missing: item.metadata.amount === null }">
              {{ formatCurrency(item.metadata.amount) }}
            </div>
          </div>

          <div class="card-tags">
            <span class="tag source" :class="item.sourceType">
              <Globe v-if="item.sourceType === 'url'" :size="10" />
              <HardDrive v-else :size="10" />
              {{ item.sourceType === 'url' ? '链接' : '本地' }}
            </span>
            <span class="tag fmt">{{ item.format.toUpperCase() }}</span>
            <span class="tag cat">{{ getCategoryLabel(item.metadata.category) }}</span>
            <span v-if="item.trimMode === 'custom'" class="tag crop">
              <Crop :size="9" />
              已裁切
            </span>
            <span v-else-if="item.trimMode === 'none'" class="tag cat">原图</span>
            <span v-if="item.duplicateStatus !== 'none'" class="tag dup">
              {{ item.duplicateStatus === 'exact_hash' ? '文件重复' : '票号重复' }}
            </span>
          </div>

          <div class="card-meta">
            <span v-if="item.metadata.invoiceNumber" class="mono" :title="item.metadata.invoiceNumber">
              No.{{ item.metadata.invoiceNumber.slice(-10) }}
            </span>
            <span v-else class="muted-meta">未识别票号</span>
            <span v-if="item.metadata.issueDate" class="mono">{{ item.metadata.issueDate }}</span>
          </div>

          <div class="card-actions">
            <button class="card-act-btn" @click="emit('rotate', item.id)" title="顺时针旋转 90°">
              <RotateCw :size="12" />
              <span>旋转</span>
            </button>
            <button class="card-act-btn" @click="emit('edit', item)" title="查看大图原票、核对金额与微调裁剪框">
              <FileEdit :size="12" />
              <span>核对/裁切</span>
            </button>
            <button class="card-act-btn danger" @click="emit('remove', item.id)" title="移除">
              <XCircle :size="12" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 底部常驻本地快捷拖放 / 手动上传区 -->
    <div class="queue-footer">
      <div
        class="local-quick-drop"
        :class="{ active: dropZoneActive }"
        @dragover="onLocalZoneDragOver"
        @dragleave="onLocalZoneDragLeave"
        @drop="onLocalZoneDrop"
      >
        <div class="quick-drop-left">
          <UploadCloud :size="16" class="quick-drop-icon" />
          <div>
            <div class="quick-drop-title">拖拽本地发票到此处</div>
            <div class="quick-drop-sub">PDF / OFD / 图片 / Ctrl+V 粘贴</div>
          </div>
        </div>
        <button class="quick-upload-btn" @click="emit('pickLocal')">
          <FilePlus2 :size="13" />
          <span>手动上传</span>
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.queue-panel {
  width: var(--queue-width, 324px);
  flex-shrink: 0;
  background: var(--bg-surface);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.panel-header {
  padding: 13px 13px 10px;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.header-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.panel-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-weight: 600;
  font-size: 14px;
  color: var(--text-primary);
}

.count-badge {
  font-family: var(--font-mono);
  font-size: 11.5px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.mini-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 7px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.mini-action:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.mini-action.danger:hover {
  background: var(--danger-soft);
  color: var(--danger);
}

.source-summary {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--text-muted);
}

.dot {
  opacity: 0.5;
}

.queue-tools {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.search-sort-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.search-box {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 8px;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  height: 29px;
  padding: 0 24px 0 26px;
  border: 1px solid var(--border-color);
  border-radius: 7px;
  background: var(--bg-subtle);
  font-size: 12px;
  outline: none;
}

.search-input:focus {
  background: #ffffff;
  border-color: var(--primary);
}

.search-clear {
  position: absolute;
  right: 6px;
  color: var(--text-muted);
  display: flex;
}

.sort-wrap {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 29px;
  padding: 0 6px;
  border: 1px solid var(--border-color);
  border-radius: 7px;
  background: #ffffff;
  color: var(--text-secondary);
  font-size: 11.5px;
}

.sort-select {
  border: none;
  background: transparent;
  outline: none;
  font-size: 11.5px;
  color: var(--text-secondary);
  cursor: pointer;
}

.filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.filter-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
}

.filter-pill.active {
  background: var(--primary-soft);
  color: var(--primary);
  border-color: var(--primary-border);
  font-weight: 600;
}

.filter-pill.warn:not(.active) {
  color: var(--warning);
  border-color: var(--warning-border);
  background: var(--warning-soft);
}

.dup-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--warning-soft);
  border: 1px solid var(--warning-border);
  color: var(--warning);
  font-size: 12px;
}

.dup-alert-text {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.dup-clean-btn {
  padding: 3px 8px;
  border-radius: 6px;
  background: #ffffff;
  border: 1px solid var(--warning-border);
  color: var(--warning);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.dup-clean-btn:hover {
  background: #fef3c7;
}

.queue-list {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.queue-empty {
  margin-top: 32px;
  padding: 18px 14px;
  text-align: center;
  color: var(--text-muted);
}

.empty-hint-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-secondary);
}

.empty-hint-sub {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
}

.reset-filter-btn {
  margin-top: 10px;
  padding: 5px 12px;
  border-radius: 7px;
  font-size: 12px;
  color: var(--primary);
  background: var(--primary-soft);
  border: 1px solid var(--primary-border);
}

.invoice-card {
  display: flex;
  gap: 9px;
  padding: 9px;
  border-radius: 10px;
  border: 1px solid var(--border-color);
  background: #ffffff;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
}

.invoice-card:hover {
  border-color: var(--primary-border);
  box-shadow: 0 3px 10px rgba(15, 23, 42, 0.05);
}

.invoice-card.unselected {
  opacity: 0.56;
  background: var(--bg-subtle);
}

.invoice-card.duplicate {
  border-color: #f59e0b;
  background: #fffdf5;
}

.invoice-card.dragging {
  opacity: 0.4;
}

.invoice-card.drag-over {
  border-top: 2px solid var(--primary);
}

.card-left {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.drag-handle {
  color: #cbd5e1;
  cursor: grab;
  display: flex;
  align-items: center;
}

.drag-handle.disabled {
  opacity: 0.3;
  cursor: default;
}

.invoice-card:hover .drag-handle:not(.disabled) {
  color: #94a3b8;
}

.check-btn {
  color: #94a3b8;
  display: flex;
  align-items: center;
}

.check-btn.checked {
  color: var(--primary);
}

.thumb-wrap {
  position: relative;
  width: 58px;
  height: 44px;
  border-radius: 6px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}

.thumb-wrap:hover {
  border-color: var(--primary);
}

.thumb-wrap img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  transition: transform 0.16s ease;
}

.index-tag {
  position: absolute;
  top: 2px;
  left: 2px;
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 600;
  background: rgba(15, 23, 42, 0.7);
  color: #ffffff;
  padding: 0 4px;
  border-radius: 4px;
  line-height: 14px;
}

.rot-tag {
  position: absolute;
  bottom: 2px;
  right: 2px;
  font-family: var(--font-mono);
  font-size: 9px;
  background: var(--primary);
  color: #ffffff;
  padding: 0 3px;
  border-radius: 3px;
  line-height: 13px;
}

.card-body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.card-row-1 {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}

.inv-name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.inv-amount {
  font-family: var(--font-mono);
  font-size: 12.5px;
  font-weight: 700;
  color: var(--accent);
  flex-shrink: 0;
}

.inv-amount.missing {
  color: var(--text-muted);
  font-weight: 500;
}

.card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 10.5px;
  padding: 1px 5px;
  border-radius: 4px;
  font-weight: 500;
}

.tag.source.local {
  background: #f1f5f9;
  color: #475569;
}

.tag.source.url {
  background: #ecfeff;
  color: #0e7490;
}

.tag.fmt {
  background: var(--primary-soft);
  color: var(--primary);
  font-family: var(--font-mono);
}

.tag.cat {
  background: #f8fafc;
  color: #64748b;
  border: 1px solid #e2e8f0;
}

.tag.crop {
  background: var(--accent-soft);
  color: var(--accent);
}

.tag.dup {
  background: #fef3c7;
  color: #b45309;
  font-weight: 600;
}

.card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: var(--text-muted);
}

.mono {
  font-family: var(--font-mono);
}

.muted-meta {
  opacity: 0.7;
}

.card-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 1px;
}

.card-act-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  border-radius: 5px;
  font-size: 11px;
  color: var(--text-secondary);
  background: var(--bg-subtle);
  border: 1px solid transparent;
}

.card-act-btn:hover {
  background: var(--primary-soft);
  color: var(--primary);
  border-color: var(--primary-border);
}

.card-act-btn.danger {
  margin-left: auto;
  background: transparent;
  color: #94a3b8;
}

.card-act-btn.danger:hover {
  background: var(--danger-soft);
  color: var(--danger);
  border-color: transparent;
}

.queue-footer {
  padding: 10px 10px 12px;
  border-top: 1px solid var(--border-color);
  background: var(--bg-subtle);
}

.local-quick-drop {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 10px;
  border-radius: 10px;
  border: 1.5px dashed #bfd0e6;
  background: #ffffff;
  transition: all 0.16s ease;
}

.local-quick-drop:hover,
.local-quick-drop.active {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.quick-drop-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.quick-drop-icon {
  color: var(--primary);
  flex-shrink: 0;
}

.quick-drop-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
}

.quick-drop-sub {
  font-size: 10.5px;
  color: var(--text-muted);
  margin-top: 1px;
}

.quick-upload-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 9px;
  border-radius: 7px;
  background: var(--primary);
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 500;
  flex-shrink: 0;
}

.quick-upload-btn:hover {
  background: var(--primary-hover);
}
</style>
