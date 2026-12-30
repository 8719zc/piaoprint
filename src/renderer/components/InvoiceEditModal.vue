<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { Crop, FileEdit, Maximize2, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-vue-next'
import type { CropBox, InvoiceCategory, InvoiceItem, InvoiceTrimMode } from '@shared/types'

type DragHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

const props = defineProps<{
  item: InvoiceItem | null
  globalAutoTrim: boolean
}>()

const emit = defineEmits<{
  close: []
  save: [
    id: string,
    patch: {
      invoiceNumber: string
      issueDate: string
      amount: number | null
      sellerName: string
      buyerName: string
      category: InvoiceCategory
      trimMode: InvoiceTrimMode
      customCropBox?: CropBox
    },
  ]
}>()

const form = reactive({
  invoiceNumber: '',
  issueDate: '',
  amountText: '',
  sellerName: '',
  buyerName: '',
  category: 'vat_digital' as InvoiceCategory,
  trimMode: 'auto' as InvoiceTrimMode,
})

const cropBox = ref<CropBox>({ x: 0, y: 0, w: 1, h: 1 })
const previewZoom = ref(1)
const stageImgWrapRef = ref<HTMLElement | null>(null)

let dragState: {
  handle: DragHandle
  startX: number
  startY: number
  rectW: number
  rectH: number
  origin: CropBox
} | null = null

const displayedBox = computed<CropBox>(() => {
  if (!props.item) return { x: 0, y: 0, w: 1, h: 1 }
  if (form.trimMode === 'none') return { x: 0, y: 0, w: 1, h: 1 }
  if (form.trimMode === 'custom') return cropBox.value
  return props.globalAutoTrim ? props.item.autoCropBox : { x: 0, y: 0, w: 1, h: 1 }
})

const cropPercentText = computed(() => {
  const b = displayedBox.value
  return `${Math.round(b.w * 100)}% × ${Math.round(b.h * 100)}%`
})

watch(
  () => props.item,
  (it) => {
    if (!it) return
    form.invoiceNumber = it.metadata.invoiceNumber
    form.issueDate = it.metadata.issueDate
    form.amountText = it.metadata.amount !== null ? String(it.metadata.amount) : ''
    form.sellerName = it.metadata.sellerName
    form.buyerName = it.metadata.buyerName
    form.category = it.metadata.category
    form.trimMode = it.trimMode || 'auto'
    cropBox.value = it.customCropBox
      ? { ...it.customCropBox }
      : { ...it.autoCropBox }
    previewZoom.value = 1
  },
  { immediate: true },
)

function selectTrimMode(mode: InvoiceTrimMode) {
  form.trimMode = mode
  if (mode === 'custom' && props.item && !props.item.customCropBox) {
    cropBox.value = { ...props.item.autoCropBox }
  }
}

function resetCropToAuto() {
  if (!props.item) return
  cropBox.value = { ...props.item.autoCropBox }
  form.trimMode = 'auto'
}

function startDrag(handle: DragHandle, ev: MouseEvent) {
  if (!stageImgWrapRef.value) return
  ev.preventDefault()
  ev.stopPropagation()

  // 一旦用户拖动手柄，自动进入手动微调裁剪模式
  if (form.trimMode !== 'custom') {
    cropBox.value = { ...displayedBox.value }
    form.trimMode = 'custom'
  }

  const rect = stageImgWrapRef.value.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return

  dragState = {
    handle,
    startX: ev.clientX,
    startY: ev.clientY,
    rectW: rect.width,
    rectH: rect.height,
    origin: { ...cropBox.value },
  }

  window.addEventListener('mousemove', onMouseMove)
  window.addEventListener('mouseup', onMouseUp)
}

function onMouseMove(ev: MouseEvent) {
  if (!dragState) return
  const dx = (ev.clientX - dragState.startX) / dragState.rectW
  const dy = (ev.clientY - dragState.startY) / dragState.rectH
  const o = dragState.origin
  const minSize = 0.08

  let x0 = o.x
  let y0 = o.y
  let x1 = o.x + o.w
  let y1 = o.y + o.h

  if (dragState.handle === 'move') {
    const nx = Math.max(0, Math.min(1 - o.w, o.x + dx))
    const ny = Math.max(0, Math.min(1 - o.h, o.y + dy))
    cropBox.value = { x: nx, y: ny, w: o.w, h: o.h }
    return
  }

  if (dragState.handle.includes('w')) {
    x0 = Math.max(0, Math.min(x1 - minSize, o.x + dx))
  }
  if (dragState.handle.includes('e')) {
    x1 = Math.min(1, Math.max(x0 + minSize, o.x + o.w + dx))
  }
  if (dragState.handle.includes('n')) {
    y0 = Math.max(0, Math.min(y1 - minSize, o.y + dy))
  }
  if (dragState.handle.includes('s')) {
    y1 = Math.min(1, Math.max(y0 + minSize, o.y + o.h + dy))
  }

  cropBox.value = {
    x: x0,
    y: y0,
    w: x1 - x0,
    h: y1 - y0,
  }
}

function onMouseUp() {
  dragState = null
  window.removeEventListener('mousemove', onMouseMove)
  window.removeEventListener('mouseup', onMouseUp)
}

onBeforeUnmount(() => {
  onMouseUp()
})

function handleSave() {
  if (!props.item) return
  const parsed = Number.parseFloat(form.amountText.replace(/[,，\s¥￥]/g, ''))
  emit('save', props.item.id, {
    invoiceNumber: form.invoiceNumber.trim(),
    issueDate: form.issueDate.trim(),
    amount: Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null,
    sellerName: form.sellerName.trim(),
    buyerName: form.buyerName.trim(),
    category: form.category,
    trimMode: form.trimMode,
    customCropBox: form.trimMode === 'custom' ? { ...cropBox.value } : props.item.customCropBox,
  })
}
</script>

<template>
  <div v-if="item" class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card inspect-modal">
      <div class="modal-header">
        <div class="modal-title">
          <span class="title-icon"><FileEdit :size="16" /></span>
          <span>原图核对与手动裁切</span>
          <span class="file-pill" :title="item.name">{{ item.name }}</span>
        </div>
        <button class="btn-icon" @click="emit('close')" title="关闭">
          <X :size="17" />
        </button>
      </div>

      <div class="inspect-body">
        <!-- 左侧：高清原图查看 + 可视化裁剪框微调 -->
        <div class="viewer-pane">
          <div class="viewer-toolbar">
            <div class="trim-seg">
              <button :class="{ active: form.trimMode === 'auto' }" @click="selectTrimMode('auto')">
                智能去白边
              </button>
              <button :class="{ active: form.trimMode === 'custom' }" @click="selectTrimMode('custom')">
                <Crop :size="12" />
                <span>手动框选</span>
              </button>
              <button :class="{ active: form.trimMode === 'none' }" @click="selectTrimMode('none')">
                <Maximize2 :size="12" />
                <span>全幅原图</span>
              </button>
            </div>

            <div class="viewer-right-tools">
              <span class="crop-ratio-chip">{{ cropPercentText }}</span>
              <button class="tool-mini" @click="resetCropToAuto" title="恢复自动检测框">
                <RotateCcw :size="13" />
              </button>
              <button class="tool-mini" @click="previewZoom = Math.max(0.8, +(previewZoom - 0.25).toFixed(2))" title="缩小">
                <ZoomOut :size="13" />
              </button>
              <span class="zoom-pct">{{ Math.round(previewZoom * 100) }}%</span>
              <button class="tool-mini" @click="previewZoom = Math.min(2.2, +(previewZoom + 0.25).toFixed(2))" title="放大看细节">
                <ZoomIn :size="13" />
              </button>
            </div>
          </div>

          <div class="viewer-stage">
            <div
              ref="stageImgWrapRef"
              class="crop-image-wrap"
              :style="{
                width: `${Math.round(520 * previewZoom)}px`,
              }"
            >
              <img :src="item.previewDataUrl" :alt="item.name" class="source-img" draggable="false" />

              <!-- 四周半透明裁切遮罩 -->
              <template v-if="form.trimMode !== 'none'">
                <div class="mask-part" :style="{ top: 0, left: 0, right: 0, height: `${displayedBox.y * 100}%` }" />
                <div
                  class="mask-part"
                  :style="{
                    top: `${(displayedBox.y + displayedBox.h) * 100}%`,
                    left: 0,
                    right: 0,
                    bottom: 0,
                  }"
                />
                <div
                  class="mask-part"
                  :style="{
                    top: `${displayedBox.y * 100}%`,
                    left: 0,
                    width: `${displayedBox.x * 100}%`,
                    height: `${displayedBox.h * 100}%`,
                  }"
                />
                <div
                  class="mask-part"
                  :style="{
                    top: `${displayedBox.y * 100}%`,
                    left: `${(displayedBox.x + displayedBox.w) * 100}%`,
                    right: 0,
                    height: `${displayedBox.h * 100}%`,
                  }"
                />

                <!-- 可拖拽裁剪框 -->
                <div
                  class="crop-rect"
                  :class="{ custom: form.trimMode === 'custom' }"
                  :style="{
                    left: `${displayedBox.x * 100}%`,
                    top: `${displayedBox.y * 100}%`,
                    width: `${displayedBox.w * 100}%`,
                    height: `${displayedBox.h * 100}%`,
                  }"
                  @mousedown="startDrag('move', $event)"
                >
                  <span class="handle h-nw" @mousedown="startDrag('nw', $event)" />
                  <span class="handle h-ne" @mousedown="startDrag('ne', $event)" />
                  <span class="handle h-sw" @mousedown="startDrag('sw', $event)" />
                  <span class="handle h-se" @mousedown="startDrag('se', $event)" />
                  <span class="handle h-n" @mousedown="startDrag('n', $event)" />
                  <span class="handle h-s" @mousedown="startDrag('s', $event)" />
                  <span class="handle h-w" @mousedown="startDrag('w', $event)" />
                  <span class="handle h-e" @mousedown="startDrag('e', $event)" />
                </div>
              </template>
            </div>
          </div>

          <div class="viewer-foot">
            拖动蓝色框的四角或四边即可微调单张发票裁切范围（手机拍票带背景/扫描歪斜时超实用）
          </div>
        </div>

        <!-- 右侧：结构化发票信息核对 -->
        <div class="form-pane">
          <div class="form-heading">发票信息核对与补录</div>

          <div>
            <label class="field-label">票据类型</label>
            <select v-model="form.category" class="select-input">
              <option value="vat_digital">数电票</option>
              <option value="vat_electronic">增值税电子发票</option>
              <option value="train_ticket">火车票</option>
              <option value="flight_itinerary">航空行程单</option>
              <option value="quota_or_image">图片票据</option>
              <option value="unknown">其他电子票据</option>
            </select>
          </div>

          <div>
            <label class="field-label">价税合计金额（元）</label>
            <input
              v-model="form.amountText"
              class="text-input mono amount-input"
              placeholder="例如 1280.00"
            />
          </div>

          <div>
            <label class="field-label">发票号码（用于查重、封面与归档重命名）</label>
            <input
              v-model="form.invoiceNumber"
              class="text-input mono"
              placeholder="20位或8位发票号码"
            />
          </div>

          <div>
            <label class="field-label">开票日期</label>
            <input v-model="form.issueDate" class="text-input mono" placeholder="YYYY-MM-DD" />
          </div>

          <div>
            <label class="field-label">销售方名称</label>
            <input v-model="form.sellerName" class="text-input" placeholder="如：XX科技有限公司" />
          </div>

          <div>
            <label class="field-label">购买方名称</label>
            <input v-model="form.buyerName" class="text-input" placeholder="选填" />
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-outline" @click="emit('close')">取消</button>
        <button class="btn btn-primary" @click="handleSave">保存修改与裁切</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.inspect-modal {
  max-width: 980px;
  height: 82vh;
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

.file-pill {
  font-size: 12px;
  font-weight: 400;
  color: var(--text-muted);
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  padding: 2px 9px;
  border-radius: 999px;
  max-width: 380px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.inspect-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 1fr 310px;
  overflow: hidden;
}

.viewer-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: #eaeff5;
  border-right: 1px solid var(--border-color);
}

.viewer-toolbar {
  padding: 10px 14px;
  background: #ffffff;
  border-bottom: 1px solid var(--border-color);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.trim-seg {
  display: flex;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
}

.trim-seg button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.trim-seg button.active {
  background: #ffffff;
  color: var(--primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.viewer-right-tools {
  display: flex;
  align-items: center;
  gap: 5px;
}

.crop-ratio-chip {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--primary);
  background: var(--primary-soft);
  padding: 2px 7px;
  border-radius: 6px;
  margin-right: 4px;
}

.tool-mini {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
  background: #ffffff;
}

.tool-mini:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.zoom-pct {
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--text-secondary);
  min-width: 38px;
  text-align: center;
}

.viewer-stage {
  flex: 1;
  overflow: auto;
  padding: 20px;
  display: flex;
  align-items: flex-start;
  justify-content: center;
}

.crop-image-wrap {
  position: relative;
  background: #ffffff;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
  user-select: none;
  flex-shrink: 0;
}

.source-img {
  display: block;
  width: 100%;
  height: auto;
  pointer-events: none;
}

.mask-part {
  position: absolute;
  background: rgba(15, 23, 42, 0.42);
  pointer-events: none;
}

.crop-rect {
  position: absolute;
  border: 2px solid #2563eb;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.8) inset;
  cursor: move;
}

.crop-rect.custom {
  border-color: #c84b31;
}

.handle {
  position: absolute;
  width: 10px;
  height: 10px;
  background: #ffffff;
  border: 2px solid #1e4b8f;
  border-radius: 2px;
}

.crop-rect.custom .handle {
  border-color: #c84b31;
}

.h-nw { top: -5px; left: -5px; cursor: nwse-resize; }
.h-ne { top: -5px; right: -5px; cursor: nesw-resize; }
.h-sw { bottom: -5px; left: -5px; cursor: nesw-resize; }
.h-se { bottom: -5px; right: -5px; cursor: nwse-resize; }
.h-n { top: -5px; left: calc(50% - 5px); cursor: ns-resize; }
.h-s { bottom: -5px; left: calc(50% - 5px); cursor: ns-resize; }
.h-w { left: -5px; top: calc(50% - 5px); cursor: ew-resize; }
.h-e { right: -5px; top: calc(50% - 5px); cursor: ew-resize; }

.viewer-foot {
  padding: 8px 14px;
  font-size: 11.5px;
  color: var(--text-muted);
  background: rgba(255, 255, 255, 0.85);
  border-top: 1px solid var(--border-color);
  text-align: center;
}

.form-pane {
  padding: 16px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: #ffffff;
}

.form-heading {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-primary);
  padding-bottom: 8px;
  border-bottom: 1px solid #eef2f6;
}

.mono {
  font-family: var(--font-mono);
}

.amount-input {
  font-size: 15px;
  font-weight: 700;
  color: var(--accent);
}
</style>
