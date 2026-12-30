<script setup lang="ts">
import { Check, Info, Sparkles, X } from 'lucide-vue-next'
import type { AppVersionInfo } from '@shared/types'
import { APP_PRODUCT_NAME, APP_RELEASE_DATE, APP_VERSION, VERSION_HISTORY } from '@shared/version'
import logoUrl from '../../../assets/logo.svg'

defineProps<{
  visible: boolean
  appInfo: AppVersionInfo | null
}>()

const emit = defineEmits<{
  close: []
}>()
</script>

<template>
  <div v-if="visible" class="modal-backdrop" @click.self="emit('close')">
    <div class="modal-card about-modal">
      <div class="modal-header">
        <div class="modal-title">
          <span class="title-icon"><Info :size="16" /></span>
          <span>关于 {{ appInfo?.name || APP_PRODUCT_NAME }}</span>
        </div>
        <button class="btn-icon" @click="emit('close')">
          <X :size="17" />
        </button>
      </div>

      <div class="modal-body">
        <div class="hero-card">
          <img :src="logoUrl" alt="票印通 Logo" class="brand-seal" />
          <div class="hero-text">
            <div class="hero-name">
              <span>{{ appInfo?.name || APP_PRODUCT_NAME }}</span>
              <span class="ver-badge">v{{ appInfo?.version || APP_VERSION }}</span>
              <span class="channel-badge">{{ appInfo?.channel || 'Stable' }}</span>
            </div>
            <p class="hero-desc">
              专注批量发票混合导入、智能识别查重、WPS 风格拼版美化与一键打印的本地桌面工具。所有发票均在本地解析处理，保护财务隐私。
            </p>
            <div class="env-tags">
              <span>发布日期：{{ appInfo?.releaseDate || APP_RELEASE_DATE }}</span>
              <span v-if="appInfo?.electronVersion">Electron {{ appInfo.electronVersion }}</span>
              <span v-if="appInfo?.chromeVersion">Chromium {{ appInfo.chromeVersion }}</span>
            </div>
          </div>
        </div>

        <div class="changelog-section">
          <div class="section-heading">
            <Sparkles :size="14" />
            <span>版本更新记录</span>
          </div>
          <div v-for="entry in VERSION_HISTORY" :key="entry.version" class="release-card">
            <div class="release-top">
              <strong>{{ entry.version }}</strong>
              <span class="release-tag">{{ entry.tag }}</span>
              <span class="release-date">{{ entry.date }}</span>
            </div>
            <p class="release-summary">{{ entry.summary }}</p>
            <ul class="release-list">
              <li v-for="(item, idx) in entry.highlights" :key="idx">
                <Check :size="13" />
                <span>{{ item }}</span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-primary" @click="emit('close')">知道了</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.about-modal {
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

.hero-card {
  display: flex;
  gap: 16px;
  padding: 16px;
  border-radius: 12px;
  background: linear-gradient(135deg, #f8fbff 0%, #f3f6fb 100%);
  border: 1px solid var(--border-color);
}

.brand-seal {
  width: 58px;
  height: 58px;
  flex-shrink: 0;
  display: block;
  filter: drop-shadow(0 6px 14px rgba(180, 48, 28, 0.24));
}

.hero-name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 17px;
  font-weight: 700;
}

.ver-badge {
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  color: var(--primary);
  background: var(--primary-soft);
  border: 1px solid var(--primary-border);
  padding: 1px 8px;
  border-radius: 999px;
}

.channel-badge {
  font-size: 11px;
  color: var(--success);
  background: var(--success-soft);
  padding: 1px 7px;
  border-radius: 999px;
}

.hero-desc {
  margin-top: 6px;
  color: var(--text-secondary);
  font-size: 12.5px;
  line-height: 1.6;
}

.env-tags {
  margin-top: 8px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 11.5px;
  color: var(--text-muted);
  font-family: var(--font-mono);
}

.section-heading {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: var(--text-primary);
  margin-bottom: 10px;
}

.release-card {
  padding: 13px 14px;
  border-radius: 10px;
  border: 1px solid var(--border-color);
  background: #ffffff;
}

.release-top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.release-top strong {
  font-family: var(--font-mono);
  font-size: 13.5px;
}

.release-tag {
  font-size: 11px;
  background: var(--accent-soft);
  color: var(--accent);
  padding: 1px 7px;
  border-radius: 999px;
  font-weight: 500;
}

.release-date {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--text-muted);
}

.release-summary {
  margin-top: 6px;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.release-list {
  list-style: none;
  margin-top: 9px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.release-list li {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  font-size: 12.5px;
  color: var(--text-primary);
  line-height: 1.5;
}

.release-list li svg {
  flex-shrink: 0;
  margin-top: 3px;
  color: var(--success);
}
</style>
