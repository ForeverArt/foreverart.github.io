/**
 * 语音播报服务
 * 基于 Web Speech API (SpeechSynthesis)
 * 支持中文播报，带防抖/冷却，避免重复播报
 */

export type SpeechEvent =
  | 'tracking_acquired'
  | 'tracking_lost'
  | 'axis_stable'
  | 'axis_wobble'
  | 'detection_started'
  | 'detection_stopped'
  | 'drift_detected'
  | 'speed_drop'
  | 'save_prompt'
  | 'video_saved'
  | 'video_discarded'

const SPEECH_TEXTS: Record<SpeechEvent, string> = {
  tracking_acquired: '已追踪到目标',
  tracking_lost:     '目标丢失',
  axis_stable:       '轴心稳定',
  axis_wobble:       '躯干晃动较大',
  detection_started: '开始检测',
  detection_stopped: '检测结束',
  drift_detected:    '双踝横移较大',
  speed_drop:        '转速低于目标',
  save_prompt:       '单击保存，双击放弃',
  video_saved:       '视频已保存',
  video_discarded:   '视频已放弃',
}

const COOLDOWNS: Record<SpeechEvent, number> = {
  tracking_acquired: 3000,
  tracking_lost:     3000,
  axis_stable:       5000,
  axis_wobble:       4000,
  detection_started: 0,
  detection_stopped: 0,
  drift_detected:    3000,
  speed_drop:        3500,
  save_prompt:       0,
  video_saved:       0,
  video_discarded:   0,
}

class SpeechService {
  private lastLive = -Infinity
  private lastTip = ''
  private lastTipAt = -Infinity
  private enabled = false
  private lastSpokenAt: Partial<Record<SpeechEvent, number>> = {}
  private voice: SpeechSynthesisVoice | null = null

  constructor() {
    // 等待语音列表加载完成后选择中文声音
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.pickVoice()
      window.speechSynthesis.onvoiceschanged = () => this.pickVoice()
    }
  }

  private pickVoice() {
    const voices = window.speechSynthesis.getVoices()
    // 优先选择中文普通话声音
    this.voice = (
      voices.find(v => v.lang === 'zh-CN' && v.localService) ??
      voices.find(v => v.lang === 'zh-CN') ??
      voices.find(v => v.lang.startsWith('zh')) ??
      null
    )
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
    if (!enabled) {
      window.speechSynthesis?.cancel()
    }
  }

  isEnabled() {
    return this.enabled
  }

  isSupported() {
    return typeof window !== 'undefined' && !!window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined'
  }

  say(text: string, settings: { rate:number; volume:number }, kind: 'live'|'priority'|'review'|'tip' = 'live', finished?: (ok:boolean)=>void) {
    if (!this.isSupported() || (!this.enabled && kind !== 'review')) return false
    const now = performance.now()
    const synth = window.speechSynthesis
    if (kind === 'live' || kind === 'tip') {
      if (synth.speaking || synth.pending || now-this.lastLive < (kind === 'tip' ? 700 : 1700)) return false
      if (kind === 'tip' && text === this.lastTip && now-this.lastTipAt < 5500) return false
      if (kind === 'tip') { this.lastTip = text; this.lastTipAt = now }
    } else synth.cancel()
    this.lastLive = now
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'zh-CN'
    utterance.rate = settings.rate
    utterance.volume = settings.volume
    if (finished) {
      utterance.onend = () => finished(true)
      utterance.onerror = () => finished(false)
    }
    if (this.voice) utterance.voice = this.voice
    synth.speak(utterance)
    return true
  }

  stop() {
    this.lastLive = this.lastTipAt = -Infinity
    window.speechSynthesis?.cancel()
  }

  speak(event: SpeechEvent) {
    if (!this.enabled || !this.isSupported()) return

    const now = Date.now()
    const last = this.lastSpokenAt[event] ?? 0
    const cooldown = COOLDOWNS[event]

    if (now - last < cooldown) return  // 冷却中，跳过

    this.lastSpokenAt[event] = now

    const text = SPEECH_TEXTS[event]
    window.speechSynthesis.cancel()  // 打断上一条

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'zh-CN'
    utterance.rate = 1.1
    utterance.pitch = 1.0
    utterance.volume = 1.0
    if (this.voice) {
      utterance.voice = this.voice
    }

    window.speechSynthesis.speak(utterance)
  }

  // 强制重置所有冷却（用于停止检测时清空状态）
  resetCooldowns() {
    this.lastSpokenAt = {}
    window.speechSynthesis?.cancel()
  }
}

// 单例
export const speechService = new SpeechService()
