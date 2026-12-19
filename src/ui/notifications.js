import {
  createElement,
  createIcons,
  MapPin, Building2, Leaf, Trees, Home, School, Hospital, Landmark,
  Store, Utensils, Coffee, Fuel, Bus, TrainFront, Ship, Anchor,
  Waves, Droplets, Flame, Shield, AlertTriangle, Factory, Warehouse,
  Tractor, Sprout, Sun, CloudRain, Zap, Wifi, Camera, Flag, Star,
  Heart, Type, Compass, Layers, Navigation, Bike, Car, ParkingCircle,
  Church, BookOpen, Trophy, Briefcase, Globe, Map, Crosshair, Pause,
  Play, Sliders, ChevronLeft, FolderPlus, Crown, Menu, Search, Plus,
  Minus, Printer, Settings2, Trash2, RotateCcw, LayoutDashboard, Folder,
  Users, Activity, DownloadCloud, FileUp, Check, X, Save, Info,
  CheckCircle2, Lock, Unlock, Eye, Edit, GitMerge, UserCheck, Ruler,
  LocateFixed, ShieldCheck, Clock, XCircle, ArrowUpDown, Download,
  Tag, Upload, Calendar, Share2, Database, Video, CloudLightning,
  Wind, Thermometer, Presentation, SkipBack, SkipForward, Radar,
  CircleDot, Radio, ExternalLink, RefreshCw, ChevronRight, ChevronUp,
  SlidersHorizontal, Maximize2, Square, Table, FileSpreadsheet,
  BarChart3, Filter, Sparkles, FileDown, ClipboardList, Building,
  CheckSquare, ChevronDown, Target, Wand2, Link2, FolderTree, Award,
  FileCheck2, Wrench, GraduationCap, HeartPulse, ShieldAlert, FileText,
  Stethoscope, Pill, Ambulance, Accessibility, Library, Microscope,
  ShoppingBag, ShoppingCart, Banknote, Scale, FireExtinguisher, Siren,
  Tent, Dam, Recycle, Umbrella, Fish, Dumbbell, Theater, Palette, Hotel,
  Flower2, Wheat, HeartHandshake, Footprints, TrainTrack, Archive,
  HardHat, MessageSquare, ThumbsUp, Send, Image, TrendingUp, Wallet,
  History, Megaphone, Construction, Paperclip, Moon, LogIn, LogOut, Hand
} from 'lucide';

const Mosque = [
  'svg',
  {
    xmlns: 'http://www.w3.org/2000/svg',
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  },
  [
    ['path', { d: 'M2 21h20' }],
    ['path', { d: 'M3 21v-8.5L4 10l1 2.5V21' }],
    ['path', { d: 'M19 21v-8.5L20 10l1 2.5V21' }],
    ['path', { d: 'M5 21v-7h14v7' }],
    ['path', { d: 'M7 14c0-3.2 2-5.4 5-7 3 1.6 5 3.8 5 7' }],
    ['path', { d: 'M12 4v3' }],
    ['circle', { cx: '12', cy: '3', r: '0.8' }],
    ['path', { d: 'M10 21v-3.5a2 2 0 0 1 4 0V21' }],
  ],
];

const Temple = [
  'svg',
  {
    xmlns: 'http://www.w3.org/2000/svg',
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  },
  [
    ['path', { d: 'M3 21h18' }],
    ['path', { d: 'M3 13q2.5-1 4-3h10q1.5 2 4 3' }],
    ['path', { d: 'M6 8q2-1 3.5-3h5q1.5 2 3.5 3' }],
    ['path', { d: 'M12 3v2' }],
    ['path', { d: 'M6 13v8' }],
    ['path', { d: 'M18 13v8' }],
    ['path', { d: 'M9 8v2' }],
    ['path', { d: 'M15 8v2' }],
    ['path', { d: 'M10 21v-4a2 2 0 0 1 4 0v4' }],
  ],
];

const SELECTED_ICONS = {
  MapPin, Building2, Leaf, Trees, Home, School, Hospital, Landmark,
  Store, Utensils, Coffee, Fuel, Bus, TrainFront, Ship, Anchor,
  Waves, Droplets, Flame, Shield, AlertTriangle, Factory, Warehouse,
  Tractor, Sprout, Sun, CloudRain, Zap, Wifi, Camera, Flag, Star,
  Heart, Type, Compass, Layers, Navigation, Bike, Car, ParkingCircle,
  Church, BookOpen, Trophy, Briefcase, Globe, Map, Crosshair, Pause,
  Play, Sliders, ChevronLeft, FolderPlus, Crown, Menu, Search, Plus,
  Minus, Printer, Settings2, Trash2, RotateCcw, LayoutDashboard, Folder,
  Users, Activity, DownloadCloud, FileUp, Check, X, Save, Info,
  CheckCircle2, Lock, Unlock, Eye, Edit, GitMerge, UserCheck, Ruler,
  LocateFixed, ShieldCheck, Clock, XCircle, ArrowUpDown, Download,
  Tag, Upload, Calendar, Share2, Database, Video, CloudLightning,
  Wind, Thermometer, Presentation, SkipBack, SkipForward, Radar,
  CircleDot, Radio, ExternalLink, RefreshCw, ChevronRight, ChevronUp,
  SlidersHorizontal, Maximize2, Square, Table, FileSpreadsheet,
  BarChart3, Filter, Sparkles, FileDown, ClipboardList, Building,
  CheckSquare, ChevronDown, Target, Wand2, Link2, FolderTree, Award,
  FileCheck2, Wrench, GraduationCap, HeartPulse, ShieldAlert, FileText,
  Stethoscope, Pill, Ambulance, Accessibility, Library, Microscope,
  ShoppingBag, ShoppingCart, Banknote, Scale, FireExtinguisher, Siren,
  Tent, Dam, Recycle, Umbrella, Fish, Dumbbell, Theater, Palette, Hotel,
  Flower2, Wheat, HeartHandshake, Footprints, TrainTrack, Archive,
  HardHat, MessageSquare, ThumbsUp, Send, Image, TrendingUp, Wallet,
  History, Megaphone, Construction, Paperclip, Moon, LogIn, LogOut, Hand,
  Mosque, Temple,
};

export const REGISTERED_ICON_NAMES = new Set(
  Object.keys(SELECTED_ICONS).map((key) =>
    key
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/([a-zA-Z])(\d+)/g, '$1-$2')
      .toLowerCase()
  )
);

function toLucidePascal(name) {
  return String(name || '').replace(/(\w)(\w*)(_|-|\s*)/g, (_, g1, g2) => g1.toUpperCase() + g2.toLowerCase());
}

export function refreshIcons(root = document) {
  if (root && root !== document && root.nodeType === 1 && !root.isConnected) {
    root.querySelectorAll('[data-lucide]').forEach((el) => {
      const iconName = el.getAttribute('data-lucide');
      const iconNode = SELECTED_ICONS[toLucidePascal(iconName)];
      if (!iconNode) return;
      const [tag, iconAttrs, children] = iconNode;
      const elAttrs = {};
      Array.from(el.attributes).forEach((a) => {
        elAttrs[a.name] = a.value;
      });
      const cls = ['lucide', `lucide-${iconName}`, elAttrs.class || '']
        .join(' ')
        .trim()
        .replace(/\s+/g, ' ');
      const svg = createElement([
        tag,
        { ...iconAttrs, 'data-lucide': iconName, ...elAttrs, class: cls },
        children,
      ]);
      el.parentNode?.replaceChild(svg, el);
    });
    return;
  }
  createIcons({ icons: SELECTED_ICONS, root });
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const iconName =
    type === 'success' ? 'check-circle-2' : type === 'error' ? 'alert-triangle' : 'info';

  toast.innerHTML = `<i data-lucide="${iconName}" class="icon-sm"></i><span></span>`;
  toast.querySelector('span').textContent = message;
  container.appendChild(toast);
  refreshIcons(toast);

  requestAnimationFrame(() => toast.classList.add('toast-visible'));
  setTimeout(() => {
    toast.classList.remove('toast-visible');
    setTimeout(() => toast.remove(), 300);
  }, 3400);
}

export function showAlertModal(title, messageHtml, type = 'info', onConfirm = null, showCancel = false) {
  const modal = document.getElementById('modal-alert');
  if (!modal) return;

  const iconContainer = document.getElementById('modal-alert-icon-container');
  const titleEl = document.getElementById('modal-alert-title');
  const msgEl = document.getElementById('modal-alert-message');
  const buttonsEl = document.getElementById('modal-alert-buttons');

  iconContainer.className = `alert-icon alert-icon-${type}`;
  const iconName =
    type === 'success' ? 'check-circle-2' : type === 'error' ? 'alert-triangle' : 'info';
  iconContainer.innerHTML = `<i data-lucide="${iconName}" class="icon-md"></i>`;

  titleEl.textContent = title;
  msgEl.innerHTML = messageHtml;
  buttonsEl.innerHTML = '';

  if (showCancel) {
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-ghost';
    cancelBtn.textContent = 'Batal';
    cancelBtn.onclick = () => modal.classList.add('hidden');
    buttonsEl.appendChild(cancelBtn);
  }

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = `btn ${type === 'error' ? 'btn-danger' : 'btn-primary'}`;
  okBtn.textContent = showCancel ? 'Lanjutkan' : 'Mengerti';
  okBtn.onclick = () => {
    modal.classList.add('hidden');
    if (onConfirm) onConfirm();
  };
  buttonsEl.appendChild(okBtn);

  modal.classList.remove('hidden');
  refreshIcons(modal);
}
