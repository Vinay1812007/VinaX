/**
 * The app's icons: Lucide (ISC licence), SVG only, never emoji
 * (2026-12-15 liquid glass brief). The export names are the app's own, so
 * call sites never name Lucide; each maps to the closest Lucide glyph at a
 * 1.8 stroke. `filled` is the active state (the current destination in the
 * dock, a liked heart): a solid fill for shapes that read solid (heart,
 * play), a soft tint inside the outline for the rest.
 */
import type { LucideIcon } from 'lucide-react';
import {
  AudioLines,
  AudioWaveform,
  Bell,
  Bookmark,
  Captions,
  Check,
  ChevronDown,
  ChevronRight,
  CircleQuestionMark,
  Clock,
  Compass,
  Download,
  Ellipsis,
  Film,
  Flashlight,
  Globe,
  GripVertical,
  Heart,
  House,
  Image,
  LayoutGrid,
  Library,
  Lightbulb,
  List,
  ListMusic,
  Maximize2,
  Megaphone,
  Mic,
  MicOff,
  MonitorSmartphone,
  Moon,
  Music,
  PanelRight,
  Pause,
  Play,
  Plus,
  Repeat,
  RefreshCw,
  ScreenShare,
  Search,
  Settings,
  Share2,
  Shield,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  SquarePlay,
  Sun,
  Users,
  Video,
  Volume2,
  VolumeX,
  WifiOff,
  X,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CircleAlert,
  Code,
  Copy,
  FolderClosed,
  Hourglass,
  LogIn,
  Menu,
  MessagesSquare,
  Music2,
  PanelLeft,
  PenLine,
  PowerOff,
  RotateCcw,
  Sparkle,
  Square,
  SquarePen,
  Star,
  VenetianMask,
  ThumbsDown,
  ThumbsUp,
  // VinaX AI composer and chat menus.
  Camera,
  Image as ImageGlyph,
  Paperclip,
  Plug,
  Trash2,
} from 'lucide-react';

interface IconProps {
  className?: string;
  /** The active / solid variant (the current destination in the dock, a liked heart). */
  filled?: boolean;
}

const STROKE = 1.8;

/** An app icon from a Lucide glyph. `solid`: `filled` fills it completely (else a soft tint inside the outline). */
function icon(Glyph: LucideIcon, opts: { solid?: boolean; alwaysFilled?: boolean } = {}) {
  const Icon = ({ className, filled }: IconProps) => {
    const on = opts.alwaysFilled || filled;
    return (
      <Glyph
        className={className ?? 'w-5 h-5'}
        strokeWidth={on && !opts.solid ? 2.2 : STROKE}
        fill={on ? 'currentColor' : 'none'}
        fillOpacity={on ? (opts.solid || opts.alwaysFilled ? 1 : 0.22) : undefined}
        aria-hidden="true"
        focusable="false"
      />
    );
  };
  Icon.displayName = `${Glyph.displayName ?? 'Lucide'}Icon`;
  return Icon;
}

// Transport: solid shapes.
export const PlayIcon = /* @__PURE__ */ icon(Play, { alwaysFilled: true });
export const PauseIcon = /* @__PURE__ */ icon(Pause, { alwaysFilled: true });
export const NextIcon = /* @__PURE__ */ icon(SkipForward, { alwaysFilled: true });
export const PrevIcon = /* @__PURE__ */ icon(SkipBack, { alwaysFilled: true });
export const ShuffleIcon = /* @__PURE__ */ icon(Shuffle);
export const RepeatIcon = /* @__PURE__ */ icon(Repeat);
export const RefreshIcon = /* @__PURE__ */ icon(RefreshCw);
export const HeartIcon = /* @__PURE__ */ icon(Heart, { solid: true });

// Destinations.
export const SearchIcon = /* @__PURE__ */ icon(Search);
export const HomeIcon = /* @__PURE__ */ icon(House);
export const CompassIcon = /* @__PURE__ */ icon(Compass);
export const LibraryIcon = /* @__PURE__ */ icon(Library);
/** Flow: the swipeable feed of reels. */
export const FlowIcon = /* @__PURE__ */ icon(SquarePlay);

// Everything else.
/** Lyrics. */
export const MicIcon = /* @__PURE__ */ icon(Mic);
export const BellIcon = /* @__PURE__ */ icon(Bell);
/** Open the full-screen player. */
export const ExpandIcon = /* @__PURE__ */ icon(Maximize2);
export const ListIcon = /* @__PURE__ */ icon(List);
export const GridIcon = /* @__PURE__ */ icon(LayoutGrid);
export const CheckIcon = /* @__PURE__ */ icon(Check);
export const ChevronRightIcon = /* @__PURE__ */ icon(ChevronRight);
export const ChevronDownIcon = /* @__PURE__ */ icon(ChevronDown);
export const SettingsIcon = /* @__PURE__ */ icon(Settings);
export const QueueIcon = /* @__PURE__ */ icon(ListMusic);
export const DotsIcon = /* @__PURE__ */ icon(Ellipsis);
export const SparkleIcon = /* @__PURE__ */ icon(Sparkles);
export const GlobeIcon = /* @__PURE__ */ icon(Globe);
export const FilmIcon = /* @__PURE__ */ icon(Film);
export const MusicIcon = /* @__PURE__ */ icon(Music);
export const ClockIcon = /* @__PURE__ */ icon(Clock);
export const DevicesIcon = /* @__PURE__ */ icon(MonitorSmartphone);
export const DownloadIcon = /* @__PURE__ */ icon(Download);
export const UsersIcon = /* @__PURE__ */ icon(Users);
export const XIcon = /* @__PURE__ */ icon(X);
export const PlusIcon = /* @__PURE__ */ icon(Plus);
export const ShareIcon = /* @__PURE__ */ icon(Share2);
export const SunIcon = /* @__PURE__ */ icon(Sun);
export const MoonIcon = /* @__PURE__ */ icon(Moon);
/** The phone's flashlight (disco lights); `filled` while it is on. */
export const FlashlightIcon = /* @__PURE__ */ icon(Flashlight);
export const WaveIcon = /* @__PURE__ */ icon(AudioWaveform);
export const VideoIcon = /* @__PURE__ */ icon(Video);
export const MegaphoneIcon = /* @__PURE__ */ icon(Megaphone);
export const HelpIcon = /* @__PURE__ */ icon(CircleQuestionMark);
/** "Suggest an idea": the Ideas & bugs button. */
export const IdeaIcon = /* @__PURE__ */ icon(Lightbulb);
export const ShieldIcon = /* @__PURE__ */ icon(Shield);
export const WaveformIcon = /* @__PURE__ */ icon(AudioLines);
/** Drag-to-reorder handles (queue rows). */
export const GripIcon = /* @__PURE__ */ icon(GripVertical);
/** Listen Later. */
export const BookmarkIcon = /* @__PURE__ */ icon(Bookmark);
/** The "Now playing view" switch: a window with its right-hand panel. */
export const PanelIcon = /* @__PURE__ */ icon(PanelRight);
/** No connection (the offline state). */
export const OfflineIcon = /* @__PURE__ */ icon(WifiOff);

/** Volume, crossed out when muted. */
export const VolumeIcon = ({ className, muted }: IconProps & { muted?: boolean }) => {
  const Glyph = muted ? VolumeX : Volume2;
  return <Glyph className={className ?? 'w-5 h-5'} strokeWidth={STROKE} aria-hidden="true" focusable="false" />;
};

// VinaX AI (features/vinaxai/ui).
/** VinaX AI's mark: one spark, in the partner colour. */
export const AiSparkIcon = /* @__PURE__ */ icon(Sparkle);
export const NewChatIcon = /* @__PURE__ */ icon(SquarePen);
export const ChatsIcon = /* @__PURE__ */ icon(MessagesSquare);
export const FolderIcon = /* @__PURE__ */ icon(FolderClosed);
export const PanelLeftIcon = /* @__PURE__ */ icon(PanelLeft);
export const MenuIcon = /* @__PURE__ */ icon(Menu);
export const StarIcon = /* @__PURE__ */ icon(Star, { solid: true });
export const SendIcon = /* @__PURE__ */ icon(ArrowUp);
export const StopIcon = /* @__PURE__ */ icon(Square, { alwaysFilled: true });
export const ArrowDownIcon = /* @__PURE__ */ icon(ArrowDown);
export const WriteIcon = /* @__PURE__ */ icon(PenLine);
export const LearnIcon = /* @__PURE__ */ icon(BookOpen);
export const CodeIcon = /* @__PURE__ */ icon(Code);
export const SongIcon = /* @__PURE__ */ icon(Music2);
export const AlertIcon = /* @__PURE__ */ icon(CircleAlert);
export const PowerOffIcon = /* @__PURE__ */ icon(PowerOff);
export const HourglassIcon = /* @__PURE__ */ icon(Hourglass);
export const SignInIcon = /* @__PURE__ */ icon(LogIn);
/** VinaX AI: an incognito chat. */
export const IncognitoIcon = /* @__PURE__ */ icon(VenetianMask);
export const RetryIcon = /* @__PURE__ */ icon(RotateCcw);
export const CopyIcon = /* @__PURE__ */ icon(Copy);

// VinaX AI voice (features/vinaxai/ui/voice).
export const MicOffIcon = /* @__PURE__ */ icon(MicOff);
export const CaptionsIcon = /* @__PURE__ */ icon(Captions);
export const ScreenShareIcon = /* @__PURE__ */ icon(ScreenShare);
export const PhotoIcon = /* @__PURE__ */ icon(Image);
export const ThumbUpIcon = /* @__PURE__ */ icon(ThumbsUp);
export const ThumbDownIcon = /* @__PURE__ */ icon(ThumbsDown);
// VinaX AI composer and chat menus (features/vinaxai/ui/compose). Each icon here
// is in the first-load chunk, so the composer reuses the ones above where it can.
export const AttachIcon = /* @__PURE__ */ icon(Paperclip);
export const CameraIcon = /* @__PURE__ */ icon(Camera);
export const ConnectorIcon = /* @__PURE__ */ icon(Plug);
export const ImageIcon = /* @__PURE__ */ icon(ImageGlyph);
export const TrashIcon = /* @__PURE__ */ icon(Trash2);
