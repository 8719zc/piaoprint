<script setup lang="ts">
import {
  FileSpreadsheet,
  LayoutGrid,
  Palette,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
} from 'lucide-vue-next'
import type { ColorPrintMode, CutLineStyle, LayoutSettings, PaperOrientation, PaperSize, PerPageMode } from '@shared/types'
import { LAYOUT_PRESETS, type LayoutPresetDefinition } from '@/core/layoutEngine'

const props = defineProps<{
  settings: LayoutSettings
}>()

const emit = defineEmits<{
  update: [patch: Partial<LayoutSettings>]
  applyPreset: [preset: LayoutPresetDefinition]
  reset: []
}>()

function setCustom(patch: Partial<LayoutSettings>) {
  emit('update', { ...patch, presetId: 'custom' })
}

function setMarginAll(val: number) {
  setCustom({
    marginTopMm: val,
    marginRightMm: val,
    marginBottomMm: val,
    marginLeftMm: val,
  })
}

const colorOptions: Array<{ value: ColorPrintMode; label: string; desc: string }> = [
  { value: 'original', label: '原色高清', desc: '保留红章矢量' },
  { value: 'grayscale', label: '黑白省墨', desc: '去底灰更省碳' },
  { value: 'enhance', label: '清晰加深', desc: '模糊票据锐化' },
]

const cutOptions: Array<{ value: CutLineStyle; label: string }> = [
  { value: 'none', label: '无' },
  { value: 'dashed', label: '虚线+剪刀' },
  { value: 'corner', label: '四角对位' },
]
</script>

<template>
  <aside class="settings-panel">
    <div class="panel-header">
      <div class="panel-title">
        <SlidersHorizontal :size="15" />
        <span>排版与打印美化</span>
        <span class="auto-save-tag" title="所有排版与打印设置会自动保存，下次打开自动恢复">自动记忆</span>
      </div>
      <button class="reset-btn" @click="emit('reset')" title="恢复默认 WPS 推荐设置">
        <RotateCcw :size="12" />
        <span>重置</span>
      </button>
    </div>

    <div class="panel-scroll">
      <!-- 1. WPS 风格一键方案 -->
      <section class="setting-group">
        <div class="group-title">
          <LayoutGrid :size="14" />
          <span>快捷拼版方案</span>
        </div>
        <div class="preset-grid">
          <button
            v-for="preset in LAYOUT_PRESETS"
            :key="preset.id"
            class="preset-card"
            :class="{ active: settings.presetId === preset.id }"
            @click="emit('applyPreset', preset)"
          >
            <div class="preset-thumb" :class="preset.id">
              <span v-if="preset.patch.perPage === 1" class="mini-slot single" />
              <template v-else-if="preset.patch.perPage === 2">
                <span class="mini-slot" />
                <span class="mini-slot" />
              </template>
              <template v-else>
                <span class="mini-slot" />
                <span class="mini-slot" />
                <span class="mini-slot" />
                <span class="mini-slot" />
              </template>
            </div>
            <div class="preset-info">
              <div class="preset-name-row">
                <span class="preset-name">{{ preset.name }}</span>
                <span class="preset-badge">{{ preset.badge }}</span>
              </div>
              <div class="preset-sub">{{ preset.subtitle }}</div>
            </div>
          </button>
        </div>
      </section>

      <!-- 2. 纸张与每页排布 -->
      <section class="setting-group">
        <div class="group-title">
          <span>纸张与布局</span>
        </div>

        <div class="control-row">
          <span class="control-label">纸张规格</span>
          <div class="seg">
            <button
              v-for="sz in (['A4', 'A5'] as PaperSize[])"
              :key="sz"
              :class="{ active: settings.paperSize === sz }"
              @click="setCustom({ paperSize: sz })"
            >
              {{ sz }}
            </button>
          </div>
        </div>

        <div class="control-row">
          <span class="control-label">纸张方向</span>
          <div class="seg">
            <button
              v-for="ori in ([{ v: 'portrait', l: '纵向' }, { v: 'landscape', l: '横向' }] as Array<{ v: PaperOrientation; l: string }>)"
              :key="ori.v"
              :class="{ active: settings.orientation === ori.v }"
              @click="setCustom({ orientation: ori.v })"
            >
              {{ ori.l }}
            </button>
          </div>
        </div>

        <div class="control-row">
          <span class="control-label">每页张数</span>
          <div class="seg seg-3">
            <button
              v-for="n in ([1, 2, 4] as PerPageMode[])"
              :key="n"
              :class="{ active: settings.perPage === n }"
              @click="setCustom({ perPage: n })"
            >
              {{ n }} 张/页
            </button>
          </div>
        </div>
      </section>

      <!-- 3. 智能裁边、裁剪线与边距 -->
      <section class="setting-group">
        <div class="group-title">
          <Scissors :size="14" />
          <span>裁边与精细排版</span>
        </div>

        <label class="toggle-row">
          <div>
            <div class="toggle-name">智能去除白边</div>
            <div class="toggle-sub">自动裁掉票面多余空白，放大有效面积</div>
          </div>
          <button
            type="button"
            class="switch"
            :class="{ active: settings.autoTrim }"
            @click="setCustom({ autoTrim: !settings.autoTrim })"
          />
        </label>

        <label class="toggle-row">
          <div>
            <div class="toggle-name">自动旋转适配方向</div>
            <div class="toggle-sub">横竖票混排时自动选最大面积朝向</div>
          </div>
          <button
            type="button"
            class="switch"
            :class="{ active: settings.autoRotate }"
            @click="setCustom({ autoRotate: !settings.autoRotate })"
          />
        </label>

        <label class="toggle-row">
          <div>
            <div class="toggle-name">票据柔和细边框</div>
            <div class="toggle-sub">给每张发票加淡灰边框，视觉更整齐</div>
          </div>
          <button
            type="button"
            class="switch"
            :class="{ active: settings.showBorder }"
            @click="setCustom({ showBorder: !settings.showBorder })"
          />
        </label>

        <div class="control-row" style="margin-top: 4px">
          <span class="control-label">裁剪辅助线</span>
          <div class="seg seg-3">
            <button
              v-for="opt in cutOptions"
              :key="opt.value"
              :class="{ active: settings.cutLineStyle === opt.value }"
              @click="setCustom({ cutLineStyle: opt.value })"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div class="slider-item">
          <div class="slider-head">
            <span>左侧装订留白（贴报销单用）</span>
            <strong>{{ settings.bindingMarginMm }} mm</strong>
          </div>
          <input
            type="range"
            min="0"
            max="25"
            step="1"
            :value="settings.bindingMarginMm"
            @input="setCustom({ bindingMarginMm: Number(($event.target as HTMLInputElement).value) })"
          />
        </div>

        <div class="slider-item">
          <div class="slider-head">
            <span>纸张四周页边距</span>
            <strong>{{ settings.marginTopMm }} mm</strong>
          </div>
          <input
            type="range"
            min="4"
            max="22"
            step="1"
            :value="settings.marginTopMm"
            @input="setMarginAll(Number(($event.target as HTMLInputElement).value))"
          />
        </div>

        <div v-if="settings.perPage > 1" class="slider-item">
          <div class="slider-head">
            <span>多票间距</span>
            <strong>{{ settings.gapMm }} mm</strong>
          </div>
          <input
            type="range"
            min="0"
            max="20"
            step="1"
            :value="settings.gapMm"
            @input="setCustom({ gapMm: Number(($event.target as HTMLInputElement).value) })"
          />
        </div>
      </section>

      <!-- 4. 打印色彩优化 -->
      <section class="setting-group">
        <div class="group-title">
          <Palette :size="14" />
          <span>打印色彩优化</span>
        </div>
        <div class="color-cards">
          <button
            v-for="opt in colorOptions"
            :key="opt.value"
            class="color-card"
            :class="{ active: settings.colorMode === opt.value }"
            @click="emit('update', { colorMode: opt.value })"
          >
            <div class="color-label">{{ opt.label }}</div>
            <div class="color-desc">{{ opt.desc }}</div>
          </button>
        </div>
      </section>

      <!-- 5. 报销汇总封面与页眉页脚 -->
      <section class="setting-group">
        <div class="group-title">
          <FileSpreadsheet :size="14" />
          <span>报销汇总封面与页眉页脚</span>
        </div>

        <label class="toggle-row">
          <div>
            <div class="toggle-name">首页附带「报销明细汇总封面」</div>
            <div class="toggle-sub">自动列出总金额、逐票明细与审批签字栏</div>
          </div>
          <button
            type="button"
            class="switch"
            :class="{ active: settings.includeSummaryCover }"
            @click="emit('update', { includeSummaryCover: !settings.includeSummaryCover })"
          />
        </label>

        <div v-if="settings.includeSummaryCover" class="cover-fields">
          <div class="grid-2">
            <div>
              <label class="mini-label">报销部门</label>
              <input
                class="text-input compact-input"
                :value="settings.coverDepartment"
                placeholder="选填，如研发部"
                @input="emit('update', { coverDepartment: ($event.target as HTMLInputElement).value })"
              />
            </div>
            <div>
              <label class="mini-label">报销人</label>
              <input
                class="text-input compact-input"
                :value="settings.coverApplicant"
                placeholder="选填，如张三"
                @input="emit('update', { coverApplicant: ($event.target as HTMLInputElement).value })"
              />
            </div>
          </div>
          <div>
            <label class="mini-label">报销事由备注</label>
            <input
              class="text-input compact-input"
              :value="settings.coverRemark"
              placeholder="选填，如 12 月上海客户拜访差旅报销"
              @input="emit('update', { coverRemark: ($event.target as HTMLInputElement).value })"
            />
          </div>
        </div>

        <label class="toggle-row" style="margin-top: 6px">
          <div>
            <div class="toggle-name">显示页眉与页脚</div>
            <div class="toggle-sub">展示报销标题、本页小计与页码</div>
          </div>
          <button
            type="button"
            class="switch"
            :class="{ active: settings.showHeaderFooter }"
            @click="emit('update', { showHeaderFooter: !settings.showHeaderFooter })"
          />
        </label>

        <div v-if="settings.showHeaderFooter" class="cover-fields">
          <div>
            <label class="mini-label">单据标题</label>
            <input
              class="text-input compact-input"
              :value="settings.headerTitle"
              placeholder="费用报销发票打印单"
              @input="emit('update', { headerTitle: ($event.target as HTMLInputElement).value })"
            />
          </div>
          <div class="inline-checks">
            <label class="inline-chk">
              <input
                type="checkbox"
                :checked="settings.showPageAmount"
                @change="emit('update', { showPageAmount: ($event.target as HTMLInputElement).checked })"
              />
              <span>页脚显示本页金额</span>
            </label>
            <label class="inline-chk">
              <input
                type="checkbox"
                :checked="settings.showPageNumber"
                @change="emit('update', { showPageNumber: ($event.target as HTMLInputElement).checked })"
              />
              <span>显示页码</span>
            </label>
          </div>
        </div>
      </section>
    </div>
  </aside>
</template>

<style scoped>
.settings-panel {
  width: var(--settings-width, 330px);
  flex-shrink: 0;
  background: var(--bg-surface);
  border-left: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.panel-header {
  padding: 14px 16px 12px;
  border-bottom: 1px solid var(--border-color);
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

.auto-save-tag {
  font-size: 10.5px;
  font-weight: 500;
  color: var(--success);
  background: var(--success-soft);
  padding: 1px 6px;
  border-radius: 999px;
}

.reset-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-muted);
  padding: 4px 8px;
  border-radius: 6px;
}

.reset-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.panel-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 14px 15px 24px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.setting-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 16px;
  border-bottom: 1px solid #eef2f6;
}

.setting-group:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.group-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: 0.2px;
}

.preset-grid {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.preset-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid var(--border-color);
  background: #ffffff;
  text-align: left;
}

.preset-card:hover {
  border-color: var(--primary-border);
  background: #fafcff;
}

.preset-card.active {
  border-color: var(--primary);
  background: var(--primary-soft);
  box-shadow: 0 0 0 1px var(--primary) inset;
}

.preset-thumb {
  width: 34px;
  height: 44px;
  border-radius: 4px;
  border: 1.5px solid #cbd5e1;
  background: #ffffff;
  padding: 3px;
  display: grid;
  gap: 2px;
  flex-shrink: 0;
}

.preset-card.active .preset-thumb {
  border-color: var(--primary);
}

.preset-thumb.wps_2up_a4 {
  grid-template-columns: 1fr;
  grid-template-rows: 1fr 1fr;
}

.preset-thumb.wps_4up_a4 {
  width: 44px;
  height: 32px;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
}

.preset-thumb.wps_1up_a4,
.preset-thumb.wps_a5_single {
  width: 44px;
  height: 32px;
  grid-template-columns: 1fr;
}

.preset-thumb.wps_mixed_compact {
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
}

.mini-slot {
  background: #dbe6f6;
  border-radius: 2px;
}

.preset-card.active .mini-slot {
  background: #6c98d8;
}

.preset-info {
  min-width: 0;
  flex: 1;
}

.preset-name-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.preset-name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-primary);
}

.preset-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--bg-hover);
  color: var(--text-secondary);
}

.preset-card.active .preset-badge {
  background: var(--primary);
  color: #ffffff;
}

.preset-sub {
  margin-top: 2px;
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.35;
}

.control-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.control-label {
  font-size: 12.5px;
  color: var(--text-secondary);
  white-space: nowrap;
}

.seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 2px;
  min-width: 162px;
}

.seg-3 {
  grid-template-columns: 1fr 1fr 1fr;
  min-width: 196px;
}

.seg button {
  padding: 5px 6px;
  border-radius: 6px;
  font-size: 11.5px;
  color: var(--text-secondary);
}

.seg button.active {
  background: #ffffff;
  color: var(--primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
}

.toggle-name {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-primary);
}

.toggle-sub {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 1px;
}

.slider-item {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.slider-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-secondary);
}

.slider-head strong {
  font-family: var(--font-mono);
  color: var(--primary);
  font-size: 12px;
}

.slider-item input[type='range'] {
  width: 100%;
  accent-color: var(--primary);
  height: 4px;
  cursor: pointer;
}

.color-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 7px;
}

.color-card {
  padding: 8px 6px;
  border-radius: 9px;
  border: 1px solid var(--border-color);
  background: #ffffff;
  text-align: center;
}

.color-card:hover {
  border-color: var(--primary-border);
}

.color-card.active {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.color-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
}

.color-card.active .color-label {
  color: var(--primary);
}

.color-desc {
  margin-top: 2px;
  font-size: 10.5px;
  color: var(--text-muted);
}

.cover-fields {
  padding: 10px;
  border-radius: 9px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.mini-label {
  display: block;
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.compact-input {
  padding: 6px 9px;
  font-size: 12px;
}

.inline-checks {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 2px;
}

.inline-chk {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  color: var(--text-secondary);
  cursor: pointer;
}

.inline-chk input {
  accent-color: var(--primary);
}
</style>
