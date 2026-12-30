import { useEffect } from 'react';
import { isNativePlatform } from '@/services/native';
import { SmartDownloads } from '@/services/downloads/smart';
import { AutoEq } from '@/services/audio/autoEq';
import { useDownloadsStore } from '@/store/downloadsStore';
import { SocialBridge } from '@/features/social/SocialBridge';
import { FeatureMarks } from '@/services/analytics/featureUse';
import { GreetingHost } from '@/features/greetings/GreetingHost';
import { PartyIntroHost } from '@/features/together/PartyIntroHost';

/** 1.38 — downloads left unfinished carry on, and downloaded playlists follow the library. */
function DownloadQueue(): null {
  useEffect(() => {
    const { items, lists, pending } = useDownloadsStore.getState();
    if (pending.length || Object.keys(lists).length || Object.keys(items).length) {
      void import('@/services/downloads/queue').then((m) => m.startDownloadQueue()).catch(() => undefined);
    }
  }, []);
  return null;
}

/** 15.0 — the background bridges (smart downloads, Auto EQ, profile/follows/releases, holiday greetings), one lazy chunk. */
export default function Bridges15() {
  return (
    <>
      {isNativePlatform() && <SmartDownloads />}
      <DownloadQueue />
      <AutoEq />
      <SocialBridge />
      <FeatureMarks />
      <GreetingHost />
      <PartyIntroHost />
    </>
  );
}
