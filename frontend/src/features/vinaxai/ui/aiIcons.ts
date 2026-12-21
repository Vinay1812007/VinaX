/**
 * VinaX AI's own icons, in VinaX AI's lazy chunk rather than the app's
 * first-load icon set (README.md › Design system › Icons): the same Lucide
 * mapping and stroke as components/Icons.tsx, whose names it re-exports so
 * VinaX AI code imports every icon from here.
 */
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Camera,
  Captions,
  CircleAlert,
  Code,
  Copy,
  FolderClosed,
  Hourglass,
  Image,
  Image as ImageGlyph,
  LogIn,
  Menu,
  MessagesSquare,
  MicOff,
  Music2,
  PanelLeft,
  Paperclip,
  PenLine,
  Plug,
  PowerOff,
  RotateCcw,
  ScreenShare,
  Square,
  SquarePen,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  VenetianMask,
} from 'lucide-react';
import { icon } from '@/components/Icons';

export * from '@/components/Icons';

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
export const IncognitoIcon = /* @__PURE__ */ icon(VenetianMask);
export const RetryIcon = /* @__PURE__ */ icon(RotateCcw);
export const CopyIcon = /* @__PURE__ */ icon(Copy);
export const MicOffIcon = /* @__PURE__ */ icon(MicOff);
export const CaptionsIcon = /* @__PURE__ */ icon(Captions);
export const ScreenShareIcon = /* @__PURE__ */ icon(ScreenShare);
export const PhotoIcon = /* @__PURE__ */ icon(Image);
export const ThumbUpIcon = /* @__PURE__ */ icon(ThumbsUp);
export const ThumbDownIcon = /* @__PURE__ */ icon(ThumbsDown);
export const AttachIcon = /* @__PURE__ */ icon(Paperclip);
export const CameraIcon = /* @__PURE__ */ icon(Camera);
export const ConnectorIcon = /* @__PURE__ */ icon(Plug);
export const ImageIcon = /* @__PURE__ */ icon(ImageGlyph);
export const TrashIcon = /* @__PURE__ */ icon(Trash2);
