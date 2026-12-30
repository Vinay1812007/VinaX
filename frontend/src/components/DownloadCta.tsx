import { Link } from 'react-router-dom';
import { isNativePlatform } from '@/services/native';

/** Desktop/web nudge to install the Android app (phone browsers get the GetAppSlot bar at the top). */
export function DownloadCta() {
  if (isNativePlatform()) return null;
  return (
    <div className="vxh-ask is-desktop-only">
      <img src="/icons/icon.svg?v=15" alt="" className="vxh-ask-icon" width={40} height={40} />
      <span className="vxh-ask-text">
        <span className="vxh-ask-title">Take VinaX anywhere</span>
        <span className="vxh-ask-sub">Background playback, lockscreen controls and offline downloads on your phone</span>
      </span>
      <Link to="/download" className="vxh-ask-btn">
        Get the app
      </Link>
    </div>
  );
}
