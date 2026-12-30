<script setup lang="ts">
import { ref } from 'vue'
import { FilePlus2, FolderInput, HardDrive, UploadCloud, X } from 'lucide-vue-next'

defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  close: []
  pickFiles: []
  pickFolder: []
  dropFiles: [files: File[]]
}>()

const dragging = ref(false)

function onDragOver(ev: DragEvent) {
  ev.preventDefault()
  dragging.value = true
}

function onDragLeave(ev: DragEvent) {
  if ((ev.currentTarget as HTMLElement)?.contains(ev.relatedTarget as Node)) return
  dragging.value = false
}

function onDrop(ev: DragEvent) {
  ev.preventDefault()
  ev.stopPropagation()
  dragging.value = false
  const files = Array.from(ev.dataTransfer?.files || [])
  if (files.length > 0) {
    emit('dropFiles', files)
  }
}
</script>

<template>
  <div v-if="visible" class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card local-modal">
      <div class="modal-header">
        <div class="modal-title">
          <span class="title-icon"><HardDrive :size="17" /></span>
          <span>本地导入发票</span>
        </div>
        <button class="btn-icon" @click="emit('close')" title="关闭">
          <X :size="17" />
        </button>
      </div>

      <div class="modal-body">
        <!-- 方式一：直接拖拽区域 -->
        <div class="option-block">
          <div class="option-head">
            <span class="step-num">方式 1</span>
            <span class="option-title">直接拖拽导入</span>
            <span class="option-tip">也支持随时直接拖到软件主窗口</span>
          </div>
          <div
            class="drop-zone"
            :class="{ dragging }"
            @dragover="onDragOver"
            @dragleave="onDragLeave"
            @drop="onDrop"
            @click="emit('pickFiles')"
          >
            <div class="drop-icon">
              <UploadCloud :size="26" />
            </div>
            <div class="drop-main">将发票文件直接拖拽到此处松手</div>
            <div class="drop-sub">
              支持多文件同时拖入：<strong>PDF</strong> · <strong>OFD 数电票</strong> · <strong>PNG / JPG / WEBP</strong> · <strong>ZIP 压缩包</strong>
            </div>
          </div>
        </div>

        <!-- 方式二：手动选择上传 -->
        <div class="option-block">
          <div class="option-head">
            <span class="step-num">方式 2</span>
            <span class="option-title">手动选择上传</span>
          </div>
          <div class="manual-grid">
            <button class="manual-card primary-card" @click="emit('pickFiles')">
              <div class="manual-icon">
                <FilePlus2 :size="20" />
              </div>
              <div class="manual-text">
                <div class="manual-title">选择发票文件</div>
                <div class="manual-desc">打开文件管理器，可按 Ctrl / Shift 多选上传</div>
              </div>
            </button>

            <button class="manual-card" @click="emit('pickFolder')">
              <div class="manual-icon folder-icon">
                <FolderInput :size="20" />
              </div>
              <div class="manual-text">
                <div class="manual-title">选择整个文件夹</div>
                <div class="manual-desc">自动扫描文件夹内所有 PDF / OFD / 图片发票</div>
              </div>
            </button>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-outline" @click="emit('close')">关闭</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.local-modal {
  max-width: 560px;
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

.option-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.option-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.step-num {
  font-size: 11px;
  font-weight: 600;
  color: var(--primary);
  background: var(--primary-soft);
  border: 1px solid var(--primary-border);
  padding: 1px 7px;
  border-radius: 999px;
}

.option-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-primary);
}

.option-tip {
  margin-left: auto;
  font-size: 11.5px;
  color: var(--text-muted);
}

.drop-zone {
  border: 2px dashed #bfd0e6;
  border-radius: 14px;
  background: linear-gradient(180deg, #fafcff 0%, #f4f8fd 100%);
  padding: 26px 20px;
  text-align: center;
  cursor: pointer;
  transition: all 0.16s ease;
}

.drop-zone:hover,
.drop-zone.dragging {
  border-color: var(--primary);
  background: var(--primary-soft);
  transform: translateY(-1px);
}

.drop-icon {
  width: 48px;
  height: 48px;
  margin: 0 auto 10px;
  border-radius: 13px;
  background: #ffffff;
  border: 1px solid var(--primary-border);
  color: var(--primary);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--shadow-sm);
}

.drop-main {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
}

.drop-sub {
  margin-top: 6px;
  font-size: 12px;
  color: var(--text-secondary);
}

.manual-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.manual-card {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 13px;
  border-radius: 12px;
  border: 1px solid var(--border-color);
  background: #ffffff;
  text-align: left;
  transition: all 0.15s ease;
}

.manual-card:hover {
  border-color: var(--primary);
  background: #fafcff;
  box-shadow: 0 4px 12px rgba(30, 75, 143, 0.08);
}

.primary-card {
  border-color: var(--primary-border);
  background: #f8fbff;
}

.manual-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--primary);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.folder-icon {
  background: #f1f5f9;
  color: var(--primary);
  border: 1px solid var(--border-color);
}

.manual-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-primary);
}

.manual-desc {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--text-muted);
  line-height: 1.45;
}
</style>
