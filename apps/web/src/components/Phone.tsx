import {
  AlarmClock, Bluetooth, Camera, CircleUserRound, CloudSun, FingerprintPattern, Flashlight,
  LockKeyhole, Moon, PenLine, Plane, Play, Power, RotateCw, Settings, SkipBack, SkipForward,
  SunMedium, Volume2, Wifi,
} from 'lucide-react';
import type { ReactNode } from 'react';
import '../styles/phone.css';

function Status({ locked }: { locked: boolean }) {
  return <div className="phone-status">
    <span>{locked ? 'Synkaeon' : '10:08'}</span>
    <div className="reception">
      <svg width="33" height="14" viewBox="0 0 33 14" fill="currentColor">
        <path d="M0 3Q7-2 14 3L7 12Z M15 12 26 1V12Z"/>
      </svg>
      <span className="battery">92</span>
    </div>
  </div>;
}

type WallpaperProps = { wallpaper: string; srcSet: string };

function LockScreen({ wallpaper, srcSet }: WallpaperProps) {
  return <>
    <img className="wallpaper" width="624" height="1248" src={wallpaper} srcSet={srcSet}
      sizes="(max-width: 840px) min(40vw, 210px), min(18vw, 256px)" alt="" fetchPriority="high" />
    <Status locked />
    <div className="lock-content">
      <LockKeyhole className="padlock" />
      <div className="lock-time"><span>10</span><span>08</span></div>
      <div className="weather">Mon, Sep 7 <CloudSun /> 24°C</div>
    </div>
    <FingerprintPattern className="fingerprint" strokeWidth={1.6} />
    <div className="lock-actions">
      <span><Flashlight /></span><span><Camera /></span>
    </div>
  </>;
}

const tiles = [
  { Icon: Wifi, name: 'Internet', info: 'Synkaeon', active: true },
  { Icon: Bluetooth, name: 'Bluetooth', info: 'On', active: true },
  { Icon: Flashlight, name: 'Flashlight' },
  { Icon: Moon, name: 'Do Not Disturb' },
  { Icon: Plane, name: 'Airplane mode' },
  { Icon: RotateCw, name: 'Auto-rotate', active: true },
];

function MediaPlayer() {
  return <div className="player">
    <div className="track">
      <span className="album" />
      <div><strong>Afterglow</strong><small>Synkaeon</small></div>
      <span className="output"><Volume2 /></span>
    </div>
    <div className="transport">
      <SkipBack fill="currentColor" />
      <svg className="progress-line" viewBox="0 0 100 12" stroke="currentColor" fill="none" strokeWidth="2.3" strokeLinecap="round">
        <path d="M2 6q3-7 6 0t6 0t6 0t6 0t6 0t6 0t6 0t6 0m2-5v10" />
        <path opacity=".5" d="M58 6h40" />
      </svg>
      <SkipForward fill="currentColor" />
      <span className="play"><Play fill="currentColor" /></span>
    </div>
  </div>;
}

function QuickSettings() {
  return <>
    <Status locked={false} />
    <div className="shade">
      <div className="shade-date">Mon, Sep 7 <AlarmClock /></div>
      <div className="brightness"><SunMedium /><i /></div>
      <div className="tiles">
        {tiles.map(({ name, Icon, info, active }) =>
          <div className={active ? 'tile enabled' : 'tile'} key={name}>
            <Icon /><span>{name}{info && <small>{info}</small>}</span>
          </div>)}
      </div>
      <div className="pager"><i /><i /><i /></div>
      <MediaPlayer />
      <div className="shade-footer">
        <PenLine /><CircleUserRound /><Settings /><span><Power /></span>
      </div>
    </div>
  </>;
}

function Frame({ children, side }: { children: ReactNode; side: string }) {
  return <div className={`phone ${side}`} aria-hidden="true">
    <i className="rocker" /><i className="power-key" />
    <div className="glass">
      <div className="screen">
        {children}
        <i className="lens" /><i className="gesture" />
      </div>
    </div>
  </div>;
}

// Rendered by Astro at build time. Only CSS variables change when a palette is selected.
export function Phones(props: WallpaperProps) {
  return <div className="phones">
    <Frame side="back"><QuickSettings /></Frame>
    <Frame side="front"><LockScreen {...props} /></Frame>
  </div>;
}
