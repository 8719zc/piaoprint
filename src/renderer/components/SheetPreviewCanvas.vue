<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import type { ComposedSheet, InvoiceItem, LayoutSettings } from '@shared/types'
import { formatCurrency } from '@/core/layoutEngine'
import { renderSheetToCanvas } from '@/core/sheetRenderer'

const props = defineProps<{
  sheet: ComposedSheet
  allItems: InvoiceItem[]
  settings: LayoutSettings
  totalPages: number
  zoom: number
  targetWidthPx?: number
}>()

const canvasRef = ref<HTMLCanvasElement | null>(null)
const rendering = ref(false)
let renderToken = 0

async function draw() {
  if (!canvasRef.value) return
  const token = ++renderToken
  rendering.value = true
  try {
    const displayW = props.targetWidthPx ?? Math.round(props.sheet.paperWidthMm * 2.55 * props.zoom)
    // 全屏大尺寸展示时自动提高渲染 DPI，保证放大后字迹依然锐利
    const adaptiveDpi = Math.max(120, Math.min(185, Math.round((displayW / props.sheet.paperWidthMm) * 25.4 * 1.45)))
    await renderSheetToCanvas(
      canvasRef.value,
      props.sheet,
      props.allItems,
      props.settings,
      props.totalPages,
      {
        dpi: adaptiveDpi,
        isPreview: true,
      },
    )
  } finally {
    if (token === renderToken) {
      rendering.value = false
    }
  }
}

onMounted(draw)

watch(
  () => [props.sheet, props.settings, props.totalPages, props.allItems, props.targetWidthPx],
  () => {
    draw()
  },
  { deep: true },
)
</script>

<template>
  <div class="sheet-card">
    <div class="sheet-meta-bar">
      <div class="sheet-meta-left">
        <span class="sheet-page-pill" :class="{ cover: sheet.kind === 'cover' }">
          {{ sheet.kind === 'cover' ? '封面 · 报销明细汇总' : `第 ${sheet.sheetIndex + 1} 页` }}
        </span>
        <span class="sheet-dims">{{ sheet.paperWidthMm }} × {{ sheet.paperHeightMm }} mm</span>
      </div>
      <div class="sheet-meta-right">
        <span v-if="sheet.kind === 'invoices'">{{ sheet.invoiceCount }} 张发票</span>
        <span class="sheet-amount">{{ formatCurrency(sheet.pageAmount) }}</span>
      </div>
    </div>

    <div
      class="paper-frame"
      :style="{
        width: `${targetWidthPx ?? Math.round(sheet.paperWidthMm * 2.55 * zoom)}px`,
        aspectRatio: `${sheet.paperWidthMm} / ${sheet.paperHeightMm}`,
      }"
    >
      <canvas ref="canvasRef" class="paper-canvas" />
      <div v-if="rendering" class="paper-loading-dot" />
    </div>
  </div>
</template>

<style scoped>
.sheet-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.sheet-meta-bar {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-muted);
  padding: 0 2px;
}

.sheet-meta-left,
.sheet-meta-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.sheet-page-pill {
  font-weight: 600;
  color: var(--text-primary);
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid var(--border-color);
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11.5px;
}

.sheet-page-pill.cover {
  color: var(--primary);
  background: var(--primary-soft);
  border-color: var(--primary-border);
}

.sheet-dims {
  font-family: var(--font-mono);
  font-size: 11px;
  opacity: 0.78;
}

.sheet-amount {
  font-family: var(--font-mono);
  font-weight: 600;
  color: var(--accent);
}

.paper-frame {
  position: relative;
  background: #ffffff;
  border-radius: 3px;
  box-shadow: var(--shadow-paper);
  overflow: hidden;
  transition: width 0.16s ease;
  border: 1px solid rgba(15, 23, 42, 0.06);
}

.paper-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.paper-loading-dot {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--primary);
  opacity: 0.65;
}
</style>
