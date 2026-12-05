/** VinaX AI — the few icons the chat needs, kept in its own lazy chunk. */
interface P { className?: string }
const base = (className?: string) => ({
  className: className ?? 'w-5 h-5', viewBox: '0 0 24 24', fill: 'none' as const, stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
});

export const ArrowUpIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>);
export const ArrowDownIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12 5v14M5.5 12.5 12 19l6.5-6.5" /></svg>);
export const ArrowLeftIcon = ({ className }: P) => (<svg {...base(className)}><path d="M19 12H5M11.5 5.5 5 12l6.5 6.5" /></svg>);
export const StopIcon = ({ className }: P) => (<svg {...base(className)} fill="currentColor" stroke="none"><rect x="6.5" y="6.5" width="11" height="11" rx="2" /></svg>);
export const CopyIcon = ({ className }: P) => (<svg {...base(className)}><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" /></svg>);
export const RetryIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" /></svg>);
export const NewChatIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12 5.5H7a2.5 2.5 0 0 0-2.5 2.5v9A2.5 2.5 0 0 0 7 19.5h9a2.5 2.5 0 0 0 2.5-2.5v-5M16.5 4.5l3 3L12 15H9v-3z" /></svg>);
export const ChevronIcon = ({ className }: P) => (<svg {...base(className)}><path d="m9 6 6 6-6 6" /></svg>);
export const PlaySmallIcon = ({ className }: P) => (<svg {...base(className)} fill="currentColor" stroke="none"><path d="M8 5.5v13l11-6.5z" /></svg>);
export const PauseSmallIcon = ({ className }: P) => (<svg {...base(className)} fill="currentColor" stroke="none"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>);
export const SparkIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5zM18.5 15.5c.3 1.6 1 2.3 2.5 2.5-1.5.2-2.2.9-2.5 2.5-.3-1.6-1-2.3-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5z" /></svg>);
export const ChevronDownSmallIcon = ({ className }: P) => (<svg {...base(className)}><path d="m6 9 6 6 6-6" /></svg>);
export const MenuIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4 7h16M4 12h16M4 17h16" /></svg>);
export const PlusSmallIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12 5v14M5 12h14" /></svg>);
export const PencilIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4.5 19.5h4l10-10a2.8 2.8 0 0 0-4-4l-10 10z" /></svg>);
export const DotsIcon = ({ className }: P) => (<svg {...base(className)} fill="currentColor" stroke="none"><circle cx="6" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18" cy="12" r="1.6" /></svg>);
export const StarIcon = ({ className, filled }: P & { filled?: boolean }) => (<svg {...base(className)} fill={filled ? 'currentColor' : 'none'}><path d="m12 4 2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8z" /></svg>);
export const TrashIcon = ({ className }: P) => (<svg {...base(className)}><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></svg>);
export const SearchSmallIcon = ({ className }: P) => (<svg {...base(className)}><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></svg>);
export const SidebarIcon = ({ className }: P) => (<svg {...base(className)}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9.5 4.5v15" /></svg>);
export const ThinkIcon = ({ className }: P) => (<svg {...base(className)}><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z" /></svg>);
export const ContinueIcon = ({ className }: P) => (<svg {...base(className)}><path d="M5 12h12M13 6l6 6-6 6" /></svg>);
export const CloseIcon = ({ className }: P) => (<svg {...base(className)}><path d="M6 6l12 12M18 6 6 18" /></svg>);
export const GlobeSmallIcon = ({ className }: P) => (<svg {...base(className)}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5S9.6 5.9 12 3.5z" /></svg>);
export const FileIcon = ({ className }: P) => (<svg {...base(className)}><path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z" /><path d="M14 3.5V8h4.5M9 13h6M9 16.5h4" /></svg>);
export const PaperclipIcon = ({ className }: P) => (<svg {...base(className)}><path d="m20 11.5-8 8a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17a1.7 1.7 0 0 1-2.4-2.4l7.6-7.6" /></svg>);
export const OpenExternalIcon = ({ className }: P) => (<svg {...base(className)}><path d="M13.5 4.5h6v6M19.5 4.5 11 13M17.5 13.5v4a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h4" /></svg>);
export const DownloadIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12 4.5v11M7 11l5 5 5-5M5 19.5h14" /></svg>);
export const MicIcon = ({ className }: P) => (<svg {...base(className)}><rect x="9" y="3.5" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" /></svg>);
export const MicOffIcon = ({ className }: P) => (<svg {...base(className)}><path d="M15 9.5V6.5a3 3 0 0 0-5.6-1.5M9 9v2.5a3 3 0 0 0 4.6 2.5M5.5 11.5a6.5 6.5 0 0 0 10.4 5.2M18.5 11.5a6.4 6.4 0 0 1-.6 2.7M12 18v2.5M4 4l16 16" /></svg>);
export const WaveIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" /></svg>);
export const VideoIcon = ({ className }: P) => (<svg {...base(className)}><rect x="3" y="6.5" width="12.5" height="11" rx="2.5" /><path d="m15.5 10.5 5-3v9l-5-3" /></svg>);
export const ScreenIcon = ({ className }: P) => (<svg {...base(className)}><rect x="3" y="4.5" width="18" height="12" rx="2" /><path d="M8.5 20h7M12 16.5V20M12 13.5V8M9.5 10.5 12 8l2.5 2.5" /></svg>);
export const FlipIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5" /></svg>);
export const MinimizeIcon = ({ className }: P) => (<svg {...base(className)}><path d="m6 9.5 6 6 6-6" /></svg>);
export const CaptionsIcon = ({ className }: P) => (<svg {...base(className)}><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="M10.5 10.2a2.2 2.2 0 1 0 0 3.6M16.5 10.2a2.2 2.2 0 1 0 0 3.6" /></svg>);
export const SpeakerIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></svg>);
export const ExpandIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4.5 9.5v-5h5M19.5 9.5v-5h-5M4.5 14.5v5h5M19.5 14.5v5h-5" /></svg>);
export const CheckIcon = ({ className }: P) => (<svg {...base(className)}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>);
export const ShareIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12 15V4.5M7.5 9 12 4.5 16.5 9M5.5 13v4.5a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V13" /></svg>);
export const FolderIcon = ({ className }: P) => (<svg {...base(className)}><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></svg>);
export const LinkIcon = ({ className }: P) => (<svg {...base(className)}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>);
// The artifacts gallery and its kinds.
export const ArtifactsIcon = ({ className }: P) => (<svg {...base(className)}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>);
export const CodeIcon = ({ className }: P) => (<svg {...base(className)}><path d="m8.5 7.5-5 4.5 5 4.5M15.5 7.5l5 4.5-5 4.5M13.5 5l-3 14" /></svg>);
export const PageIcon = ({ className }: P) => (<svg {...base(className)}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 8.5h17M6.5 6.5h.01M9 6.5h.01" /></svg>);
export const DiagramIcon = ({ className }: P) => (<svg {...base(className)}><rect x="9" y="3.5" width="6" height="5" rx="1" /><rect x="3.5" y="15.5" width="6" height="5" rx="1" /><rect x="14.5" y="15.5" width="6" height="5" rx="1" /><path d="M12 8.5v3.5M6.5 15.5V12h11v3.5" /></svg>);
export const ImageIcon = ({ className }: P) => (<svg {...base(className)}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m20.5 16-5-5-8.5 8.5" /></svg>);
export const ComponentIcon = ({ className }: P) => (<svg {...base(className)}><ellipse cx="12" cy="12" rx="9" ry="3.6" /><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)" /><circle cx="12" cy="12" r="1.2" /></svg>);
/** Incognito: a hat and glasses. */
export const IncognitoIcon = ({ className }: P) => (<svg {...base(className)}><path d="M3.5 11h17M6.5 11l1.6-5.2a1 1 0 0 1 1.3-.6l2.6 1 2.6-1a1 1 0 0 1 1.3.6l1.6 5.2" /><circle cx="8" cy="16" r="2.6" /><circle cx="16" cy="16" r="2.6" /><path d="M10.6 16h2.8" /></svg>);
/** A cog, not rays: the old drawing read as the theme's sun. */
export const SettingsIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></svg>);
export const ChatsIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h7A2.5 2.5 0 0 1 16 6.5v4a2.5 2.5 0 0 1-2.5 2.5H9l-3.5 3v-3A2.5 2.5 0 0 1 4 10.5z" /><path d="M16 9h1.5A2.5 2.5 0 0 1 20 11.5v4a2.5 2.5 0 0 1-2.5 2.5H17v2.5l-3-2.5h-2" /></svg>);
export const ResearchIcon = ({ className }: P) => (<svg {...base(className)}><circle cx="10.5" cy="10.5" r="6" /><path d="m20 20-5.2-5.2M8 10.5h5M10.5 8v5" /></svg>);
export const QuoteIcon = ({ className }: P) => (<svg {...base(className)}><path d="M9.5 7.5H6a2 2 0 0 0-2 2V12a2 2 0 0 0 2 2h2v2.5a2 2 0 0 1-2 2M20 7.5h-3.5a2 2 0 0 0-2 2V12a2 2 0 0 0 2 2h2v2.5a2 2 0 0 1-2 2" /></svg>);
export const PlugIcon = ({ className }: P) => (<svg {...base(className)}><path d="M9 3v4M15 3v4M6.5 7h11v3.5a5.5 5.5 0 0 1-11 0zM12 16v5" /></svg>);
/** A skill: a page of instructions with a spark. */
export const SkillIcon = ({ className }: P) => (<svg {...base(className)}><path d="M6 3.5h8l4 4v13H6z" /><path d="M14 3.5v4h4M12 11l1 2.2 2.2 1-2.2 1L12 17.4l-1-2.2-2.2-1 2.2-1z" /></svg>);
/** A person (Settings → Account). */
export const PersonIcon = ({ className }: P) => (<svg {...base(className)}><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></svg>);
/** A shield (Settings → Privacy). */
export const ShieldIcon = ({ className }: P) => (<svg {...base(className)}><path d="M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6z" /></svg>);
/** Sliders (Settings → General). */
export const SlidersIcon = ({ className }: P) => (<svg {...base(className)}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>);
export const KeyboardIcon = ({ className }: P) => (<svg {...base(className)}><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></svg>);
export const ThumbUpIcon = ({ className, filled }: P & { filled?: boolean }) => (<svg {...base(className)} fill={filled ? 'currentColor' : 'none'}><path d="M7.5 10.5v9H5a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 5 10.5zM7.5 10.5 11 3.5a2.5 2.5 0 0 1 2.5 2.5v3h5a2 2 0 0 1 2 2.3l-1.1 6.5a2 2 0 0 1-2 1.7H7.5" /></svg>);
export const ThumbDownIcon = ({ className, filled }: P & { filled?: boolean }) => (<svg {...base(className)} fill={filled ? 'currentColor' : 'none'}><path d="M16.5 13.5v-9H19a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5zM16.5 13.5 13 20.5a2.5 2.5 0 0 1-2.5-2.5v-3h-5a2 2 0 0 1-2-2.3l1.1-6.5a2 2 0 0 1 2-1.7h9.9" /></svg>);
export const EyeIcon = ({ className }: P) => (<svg {...base(className)}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></svg>);
export const RefreshIcon = ({ className }: P) => (<svg {...base(className)}><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" /></svg>);
