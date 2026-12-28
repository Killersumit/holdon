import {
  AlertTriangle,
  Captions,
  Check,
  Close,
  Menu,
  Microphone,
  Moon,
  Phone,
  PhoneOff,
  RotateCcw,
  Shield,
  ShieldAlert,
  Smartphone,
  Sun,
  Volume,
  VolumeOff,
} from '@withicons/react'
import type { WithIcon, WithIconStyle } from '@withicons/react'

export type IconName =
  | 'phone'
  | 'phoneOff'
  | 'mic'
  | 'volume'
  | 'volumeOff'
  | 'shield'
  | 'shieldAlert'
  | 'alertTriangle'
  | 'smartphone'
  | 'menu'
  | 'sun'
  | 'moon'
  | 'close'
  | 'check'
  | 'replay'
  | 'captions'

const ICONS: Record<IconName, WithIcon> = {
  phone: Phone,
  phoneOff: PhoneOff,
  mic: Microphone,
  volume: Volume,
  volumeOff: VolumeOff,
  shield: Shield,
  shieldAlert: ShieldAlert,
  alertTriangle: AlertTriangle,
  smartphone: Smartphone,
  menu: Menu,
  sun: Sun,
  moon: Moon,
  close: Close,
  check: Check,
  replay: RotateCcw,
  captions: Captions,
}

export interface AppIconProps {
  name: IconName
  size?: number
  className?: string
  label?: string
  style?: WithIconStyle
}

export function AppIcon({
  name,
  size = 18,
  className,
  label,
  style,
}: AppIconProps) {
  const Icon = ICONS[name]

  return (
    <Icon
      size={size}
      className={className}
      style={style}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
      focusable="false"
    />
  )
}
