// Auto-extracted subset of ISC-licensed lucide-react v0.546.0 icons used by Smakota.
import { createElement, forwardRef, type SVGProps } from "react";

export type LucideProps = SVGProps<SVGSVGElement> & {
  size?: string | number;
  absoluteStrokeWidth?: boolean;
};

type IconNode = ReadonlyArray<readonly [string, Record<string, string | number>]>;

const defaultAttributes = {
  xmlns: "http://www.w3.org/2000/svg",
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function mergeClasses(...classes: Array<string | undefined>) {
  return classes.filter((value, index, array) => Boolean(value) && value!.trim() !== "" && array.indexOf(value) === index).join(" ").trim();
}

function hasA11yProp(props: Record<string, unknown>) {
  for (const prop in props) {
    if (prop.startsWith("aria-") || prop === "role" || prop === "title") return true;
  }
  return false;
}

function createLucideIcon(iconName: string, iconNode: IconNode) {
  const Component = forwardRef<SVGSVGElement, LucideProps>(
    ({ color = "currentColor", size = 24, strokeWidth = 2, absoluteStrokeWidth, className = "", children, ...rest }, ref) =>
      createElement(
        "svg",
        {
          ref,
          ...defaultAttributes,
          width: size,
          height: size,
          stroke: color,
          strokeWidth: absoluteStrokeWidth ? (Number(strokeWidth) * 24) / Number(size) : strokeWidth,
          className: mergeClasses("lucide", `lucide-${iconName}`, className),
          ...(!children && !hasA11yProp(rest) && { "aria-hidden": "true" }),
          ...rest,
        },
        ...iconNode.map(([tag, attrs]) => createElement(tag, attrs)),
        ...(Array.isArray(children) ? children : children ? [children] : []),
      ),
  );
  Component.displayName = iconName;
  return Component;
}

export type LucideIcon = ReturnType<typeof createLucideIcon>;

export const Apple = createLucideIcon("apple", [["path",{"d":"M12 6.528V3a1 1 0 0 1 1-1h0","key":"11qiee"}],["path",{"d":"M18.237 21A15 15 0 0 0 22 11a6 6 0 0 0-10-4.472A6 6 0 0 0 2 11a15.1 15.1 0 0 0 3.763 10 3 3 0 0 0 3.648.648 5.5 5.5 0 0 1 5.178 0A3 3 0 0 0 18.237 21","key":"110c12"}]]);
export const ArrowLeft = createLucideIcon("arrow-left", [["path",{"d":"m12 19-7-7 7-7","key":"1l729n"}],["path",{"d":"M19 12H5","key":"x3x0zl"}]]);
export const ArrowRight = createLucideIcon("arrow-right", [["path",{"d":"M5 12h14","key":"1ays0h"}],["path",{"d":"m12 5 7 7-7 7","key":"xquz4c"}]]);
export const Baby = createLucideIcon("baby", [["path",{"d":"M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5","key":"1u7htd"}],["path",{"d":"M15 12h.01","key":"1k8ypt"}],["path",{"d":"M19.38 6.813A9 9 0 0 1 20.8 10.2a2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1","key":"11xh7x"}],["path",{"d":"M9 12h.01","key":"157uk2"}]]);
export const Ban = createLucideIcon("ban", [["path",{"d":"M4.929 4.929 19.07 19.071","key":"196cmz"}],["circle",{"cx":"12","cy":"12","r":"10","key":"1mglay"}]]);
export const Bean = createLucideIcon("bean", [["path",{"d":"M10.165 6.598C9.954 7.478 9.64 8.36 9 9c-.64.64-1.521.954-2.402 1.165A6 6 0 0 0 8 22c7.732 0 14-6.268 14-14a6 6 0 0 0-11.835-1.402Z","key":"1tvzk7"}],["path",{"d":"M5.341 10.62a4 4 0 1 0 5.279-5.28","key":"2cyri2"}]]);
export const BellRing = createLucideIcon("bell-ring", [["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0","key":"vwvbt9"}],["path",{"d":"M22 8c0-2.3-.8-4.3-2-6","key":"5bb3ad"}],["path",{"d":"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326","key":"11g9vi"}],["path",{"d":"M4 2C2.8 3.7 2 5.7 2 8","key":"tap9e0"}]]);
export const BookMarked = createLucideIcon("book-marked", [["path",{"d":"M10 2v8l3-3 3 3V2","key":"sqw3rj"}],["path",{"d":"M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20","key":"k3hazp"}]]);
export const BookOpen = createLucideIcon("book-open", [["path",{"d":"M12 7v14","key":"1akyts"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z","key":"ruj8y"}]]);
export const CalendarDays = createLucideIcon("calendar-days", [["path",{"d":"M8 2v4","key":"1cmpym"}],["path",{"d":"M16 2v4","key":"4m81vk"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2","key":"1hopcy"}],["path",{"d":"M3 10h18","key":"8toen8"}],["path",{"d":"M8 14h.01","key":"6423bh"}],["path",{"d":"M12 14h.01","key":"1etili"}],["path",{"d":"M16 14h.01","key":"1gbofw"}],["path",{"d":"M8 18h.01","key":"lrp35t"}],["path",{"d":"M12 18h.01","key":"mhygvu"}],["path",{"d":"M16 18h.01","key":"kzsmim"}]]);
export const CalendarPlus = createLucideIcon("calendar-plus", [["path",{"d":"M16 19h6","key":"xwg31i"}],["path",{"d":"M16 2v4","key":"4m81vk"}],["path",{"d":"M19 16v6","key":"tddt3s"}],["path",{"d":"M21 12.598V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8.5","key":"1glfrc"}],["path",{"d":"M3 10h18","key":"8toen8"}],["path",{"d":"M8 2v4","key":"1cmpym"}]]);
export const Camera = createLucideIcon("camera", [["path",{"d":"M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z","key":"18u6gg"}],["circle",{"cx":"12","cy":"13","r":"3","key":"1vg3eu"}]]);
export const Carrot = createLucideIcon("carrot", [["path",{"d":"M2.27 21.7s9.87-3.5 12.73-6.36a4.5 4.5 0 0 0-6.36-6.37C5.77 11.84 2.27 21.7 2.27 21.7zM8.64 14l-2.05-2.04M15.34 15l-2.46-2.46","key":"rfqxbe"}],["path",{"d":"M22 9s-1.33-2-3.5-2C16.86 7 15 9 15 9s1.33 2 3.5 2S22 9 22 9z","key":"6b25w4"}],["path",{"d":"M15 2s-2 1.33-2 3.5S15 9 15 9s2-1.84 2-3.5C17 3.33 15 2 15 2z","key":"fn65lo"}]]);
export const Check = createLucideIcon("check", [["path",{"d":"M20 6 9 17l-5-5","key":"1gmf2c"}]]);
export const ChefHat = createLucideIcon("chef-hat", [["path",{"d":"M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z","key":"1qvrer"}],["path",{"d":"M6 17h12","key":"1jwigz"}]]);
export const ChevronDown = createLucideIcon("chevron-down", [["path",{"d":"m6 9 6 6 6-6","key":"qrunsl"}]]);
export const ChevronLeft = createLucideIcon("chevron-left", [["path",{"d":"m15 18-6-6 6-6","key":"1wnfg3"}]]);
export const ChevronRight = createLucideIcon("chevron-right", [["path",{"d":"m9 18 6-6-6-6","key":"mthhwq"}]]);
export const CircleAlert = createLucideIcon("circle-alert", [["circle",{"cx":"12","cy":"12","r":"10","key":"1mglay"}],["line",{"x1":"12","x2":"12","y1":"8","y2":"12","key":"1pkeuh"}],["line",{"x1":"12","x2":"12.01","y1":"16","y2":"16","key":"4dfq90"}]]);
export const CircleCheck = createLucideIcon("circle-check", [["circle",{"cx":"12","cy":"12","r":"10","key":"1mglay"}],["path",{"d":"m9 12 2 2 4-4","key":"dzmm74"}]]);
export const ClipboardPaste = createLucideIcon("clipboard-paste", [["path",{"d":"M11 14h10","key":"1w8e9d"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v1.344","key":"1e62lh"}],["path",{"d":"m17 18 4-4-4-4","key":"z2g111"}],["path",{"d":"M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.793-1.113","key":"bjbb7m"}],["rect",{"x":"8","y":"2","width":"8","height":"4","rx":"1","key":"ublpy"}]]);
export const Clock = createLucideIcon("clock", [["path",{"d":"M12 6v6l4 2","key":"mmk7yg"}],["circle",{"cx":"12","cy":"12","r":"10","key":"1mglay"}]]);
export const Cloud = createLucideIcon("cloud", [["path",{"d":"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z","key":"p7xjir"}]]);
export const CloudOff = createLucideIcon("cloud-off", [["path",{"d":"m2 2 20 20","key":"1ooewy"}],["path",{"d":"M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193","key":"yfwify"}],["path",{"d":"M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07","key":"jlfiyv"}]]);
export const Coffee = createLucideIcon("coffee", [["path",{"d":"M10 2v2","key":"7u0qdc"}],["path",{"d":"M14 2v2","key":"6buw04"}],["path",{"d":"M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1","key":"pwadti"}],["path",{"d":"M6 2v2","key":"colzsn"}]]);
export const CookingPot = createLucideIcon("cooking-pot", [["path",{"d":"M2 12h20","key":"9i4pu4"}],["path",{"d":"M20 12v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8","key":"u0tga0"}],["path",{"d":"m4 8 16-4","key":"16g0ng"}],["path",{"d":"m8.86 6.78-.45-1.81a2 2 0 0 1 1.45-2.43l1.94-.48a2 2 0 0 1 2.43 1.46l.45 1.8","key":"12cejc"}]]);
export const Copy = createLucideIcon("copy", [["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2","key":"17jyea"}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2","key":"zix9uf"}]]);
export const CopyPlus = createLucideIcon("copy-plus", [["line",{"x1":"15","x2":"15","y1":"12","y2":"18","key":"1p7wdc"}],["line",{"x1":"12","x2":"18","y1":"15","y2":"15","key":"1nscbv"}],["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2","key":"17jyea"}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2","key":"zix9uf"}]]);
export const Croissant = createLucideIcon("croissant", [["path",{"d":"M10.2 18H4.774a1.5 1.5 0 0 1-1.352-.97 11 11 0 0 1 .132-6.487","key":"14kkz9"}],["path",{"d":"M18 10.2V4.774a1.5 1.5 0 0 0-.97-1.352 11 11 0 0 0-6.486.132","key":"1g7v07"}],["path",{"d":"M18 5a4 3 0 0 1 4 3 2 2 0 0 1-2 2 10 10 0 0 0-5.139 1.42","key":"ratg6b"}],["path",{"d":"M5 18a3 4 0 0 0 3 4 2 2 0 0 0 2-2 10 10 0 0 1 1.42-5.14","key":"4454f0"}],["path",{"d":"M8.709 2.554a10 10 0 0 0-6.155 6.155 1.5 1.5 0 0 0 .676 1.626l9.807 5.42a2 2 0 0 0 2.718-2.718l-5.42-9.807a1.5 1.5 0 0 0-1.626-.676","key":"qmemie"}]]);
export const Droplets = createLucideIcon("droplets", [["path",{"d":"M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z","key":"1ptgy4"}],["path",{"d":"M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97","key":"1sl1rz"}]]);
export const Drumstick = createLucideIcon("drumstick", [["path",{"d":"M15.4 15.63a7.875 6 135 1 1 6.23-6.23 4.5 3.43 135 0 0-6.23 6.23","key":"1dtqwm"}],["path",{"d":"m8.29 12.71-2.6 2.6a2.5 2.5 0 1 0-1.65 4.65A2.5 2.5 0 1 0 8.7 18.3l2.59-2.59","key":"1oq1fw"}]]);
export const Egg = createLucideIcon("egg", [["path",{"d":"M12 2C8 2 4 8 4 14a8 8 0 0 0 16 0c0-6-4-12-8-12","key":"1le142"}]]);
export const Ellipsis = createLucideIcon("ellipsis", [["circle",{"cx":"12","cy":"12","r":"1","key":"41hilf"}],["circle",{"cx":"19","cy":"12","r":"1","key":"1wjl8i"}],["circle",{"cx":"5","cy":"12","r":"1","key":"1pcz8c"}]]);
export const ExternalLink = createLucideIcon("external-link", [["path",{"d":"M15 3h6v6","key":"1q9fwt"}],["path",{"d":"M10 14 21 3","key":"gplh6r"}],["path",{"d":"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6","key":"a6xqqp"}]]);
export const Eye = createLucideIcon("eye", [["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0","key":"1nclc0"}],["circle",{"cx":"12","cy":"12","r":"3","key":"1v7zrd"}]]);
export const EyeOff = createLucideIcon("eye-off", [["path",{"d":"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49","key":"ct8e1f"}],["path",{"d":"M14.084 14.158a3 3 0 0 1-4.242-4.242","key":"151rxh"}],["path",{"d":"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143","key":"13bj9a"}],["path",{"d":"m2 2 20 20","key":"1ooewy"}]]);
export const Fish = createLucideIcon("fish", [["path",{"d":"M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z","key":"15baut"}],["path",{"d":"M18 12v.5","key":"18hhni"}],["path",{"d":"M16 17.93a9.77 9.77 0 0 1 0-11.86","key":"16dt7o"}],["path",{"d":"M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33","key":"l9di03"}],["path",{"d":"M10.46 7.26C10.2 5.88 9.17 4.24 8 3h5.8a2 2 0 0 1 1.98 1.67l.23 1.4","key":"1kjonw"}],["path",{"d":"m16.01 17.93-.23 1.4A2 2 0 0 1 13.8 21H9.5a5.96 5.96 0 0 0 1.49-3.98","key":"1zlm23"}]]);
export const Flame = createLucideIcon("flame", [["path",{"d":"M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4","key":"1slcih"}]]);
export const Flower2 = createLucideIcon("flower-2", [["path",{"d":"M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1","key":"3pnvol"}],["circle",{"cx":"12","cy":"8","r":"2","key":"1822b1"}],["path",{"d":"M12 10v12","key":"6ubwww"}],["path",{"d":"M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5Z","key":"9hd38g"}],["path",{"d":"M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z","key":"ufn41s"}]]);
export const Folder = createLucideIcon("folder", [["path",{"d":"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z","key":"1kt360"}]]);
export const Grid2X2 = createLucideIcon("grid-2x2", [["path",{"d":"M12 3v18","key":"108xh3"}],["path",{"d":"M3 12h18","key":"1i2n21"}],["rect",{"x":"3","y":"3","width":"18","height":"18","rx":"2","key":"h1oib"}]]);
export const Heart = createLucideIcon("heart", [["path",{"d":"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5","key":"mvr1a0"}]]);
export const History = createLucideIcon("history", [["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8","key":"1357e3"}],["path",{"d":"M3 3v5h5","key":"1xhq8a"}],["path",{"d":"M12 7v5l4 2","key":"1fdv2h"}]]);
export const ImageUp = createLucideIcon("image-up", [["path",{"d":"M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21","key":"9csbqa"}],["path",{"d":"m14 19.5 3-3 3 3","key":"9vmjn0"}],["path",{"d":"M17 22v-5.5","key":"1aa6fl"}],["circle",{"cx":"9","cy":"9","r":"2","key":"af1f0g"}]]);
export const LayoutList = createLucideIcon("layout-list", [["rect",{"width":"7","height":"7","x":"3","y":"3","rx":"1","key":"1g98yp"}],["rect",{"width":"7","height":"7","x":"3","y":"14","rx":"1","key":"1bb6yr"}],["path",{"d":"M14 4h7","key":"3xa0d5"}],["path",{"d":"M14 9h7","key":"1icrd9"}],["path",{"d":"M14 15h7","key":"1mj8o2"}],["path",{"d":"M14 20h7","key":"11slyb"}]]);
export const Leaf = createLucideIcon("leaf", [["path",{"d":"M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z","key":"nnexq3"}],["path",{"d":"M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12","key":"mt58a7"}]]);
export const List = createLucideIcon("list", [["path",{"d":"M3 5h.01","key":"18ugdj"}],["path",{"d":"M3 12h.01","key":"nlz23k"}],["path",{"d":"M3 19h.01","key":"noohij"}],["path",{"d":"M8 5h13","key":"1pao27"}],["path",{"d":"M8 12h13","key":"1za7za"}],["path",{"d":"M8 19h13","key":"m83p4d"}]]);
export const ListChecks = createLucideIcon("list-checks", [["path",{"d":"M13 5h8","key":"a7qcls"}],["path",{"d":"M13 12h8","key":"h98zly"}],["path",{"d":"M13 19h8","key":"c3s6r1"}],["path",{"d":"m3 17 2 2 4-4","key":"1jhpwq"}],["path",{"d":"m3 7 2 2 4-4","key":"1obspn"}]]);
export const Loader2 = createLucideIcon("loader-circle", [["path",{"d":"M21 12a9 9 0 1 1-6.219-8.56","key":"13zald"}]]);
export const LockKeyhole = createLucideIcon("lock-keyhole", [["circle",{"cx":"12","cy":"16","r":"1","key":"1au0dj"}],["rect",{"x":"3","y":"10","width":"18","height":"12","rx":"2","key":"6s8ecr"}],["path",{"d":"M7 10V7a5 5 0 0 1 10 0v3","key":"1pqi11"}]]);
export const LogIn = createLucideIcon("log-in", [["path",{"d":"m10 17 5-5-5-5","key":"1bsop3"}],["path",{"d":"M15 12H3","key":"6jk70r"}],["path",{"d":"M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4","key":"u53s6r"}]]);
export const LogOut = createLucideIcon("log-out", [["path",{"d":"m16 17 5-5-5-5","key":"1bji2h"}],["path",{"d":"M21 12H9","key":"dn1m92"}],["path",{"d":"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4","key":"1uf3rs"}]]);
export const Menu = createLucideIcon("menu", [["path",{"d":"M4 5h16","key":"1tepv9"}],["path",{"d":"M4 12h16","key":"1lakjw"}],["path",{"d":"M4 19h16","key":"1djgab"}]]);
export const MessageCircle = createLucideIcon("message-circle", [["path",{"d":"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719","key":"1sd12s"}]]);
export const Milk = createLucideIcon("milk", [["path",{"d":"M8 2h8","key":"1ssgc1"}],["path",{"d":"M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2","key":"qtp12x"}],["path",{"d":"M7 15a6.472 6.472 0 0 1 5 0 6.47 6.47 0 0 0 5 0","key":"ygeh44"}]]);
export const Minus = createLucideIcon("minus", [["path",{"d":"M5 12h14","key":"1ays0h"}]]);
export const Moon = createLucideIcon("moon", [["path",{"d":"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401","key":"kfwtm"}]]);
export const Nut = createLucideIcon("nut", [["path",{"d":"M12 4V2","key":"1k5q1u"}],["path",{"d":"M5 10v4a7.004 7.004 0 0 0 5.277 6.787c.412.104.802.292 1.102.592L12 22l.621-.621c.3-.3.69-.488 1.102-.592A7.003 7.003 0 0 0 19 14v-4","key":"1tgyif"}],["path",{"d":"M12 4C8 4 4.5 6 4 8c-.243.97-.919 1.952-2 3 1.31-.082 1.972-.29 3-1 .54.92.982 1.356 2 2 1.452-.647 1.954-1.098 2.5-2 .595.995 1.151 1.427 2.5 2 1.31-.621 1.862-1.058 2.5-2 .629.977 1.162 1.423 2.5 2 1.209-.548 1.68-.967 2-2 1.032.916 1.683 1.157 3 1-1.297-1.036-1.758-2.03-2-3-.5-2-4-4-8-4Z","key":"tnsqj"}]]);
export const PackageCheck = createLucideIcon("package-check", [["path",{"d":"m16 16 2 2 4-4","key":"gfu2re"}],["path",{"d":"M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14","key":"e7tb2h"}],["path",{"d":"m7.5 4.27 9 5.15","key":"1c824w"}],["polyline",{"points":"3.29 7 12 12 20.71 7","key":"ousv84"}],["line",{"x1":"12","x2":"12","y1":"22","y2":"12","key":"a4e8g8"}]]);
export const Pause = createLucideIcon("pause", [["rect",{"x":"14","y":"3","width":"5","height":"18","rx":"1","key":"kaeet6"}],["rect",{"x":"5","y":"3","width":"5","height":"18","rx":"1","key":"1wsw3u"}]]);
export const Pencil = createLucideIcon("pencil", [["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z","key":"1a8usu"}],["path",{"d":"m15 5 4 4","key":"1mk7zo"}]]);
export const Pin = createLucideIcon("pin", [["path",{"d":"M12 17v5","key":"bb1du9"}],["path",{"d":"M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z","key":"1nkz8b"}]]);
export const Play = createLucideIcon("play", [["path",{"d":"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z","key":"10ikf1"}]]);
export const Plus = createLucideIcon("plus", [["path",{"d":"M5 12h14","key":"1ays0h"}],["path",{"d":"M12 5v14","key":"s699le"}]]);
export const RefreshCw = createLucideIcon("refresh-cw", [["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8","key":"v9h5vc"}],["path",{"d":"M21 3v5h-5","key":"1q7to0"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16","key":"3uifl3"}],["path",{"d":"M8 16H3v5","key":"1cv678"}]]);
export const Refrigerator = createLucideIcon("refrigerator", [["path",{"d":"M5 6a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6Z","key":"fpq118"}],["path",{"d":"M5 10h14","key":"elsbfy"}],["path",{"d":"M15 7v6","key":"1nx30x"}]]);
export const RotateCcw = createLucideIcon("rotate-ccw", [["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8","key":"1357e3"}],["path",{"d":"M3 3v5h5","key":"1xhq8a"}]]);
export const RotateCw = createLucideIcon("rotate-cw", [["path",{"d":"M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8","key":"1p45f6"}],["path",{"d":"M21 3v5h-5","key":"1q7to0"}]]);
export const Salad = createLucideIcon("salad", [["path",{"d":"M7 21h10","key":"1b0cd5"}],["path",{"d":"M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z","key":"4rw317"}],["path",{"d":"M11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1","key":"10xrj0"}],["path",{"d":"m13 12 4-4","key":"1hckqy"}],["path",{"d":"M10.9 7.25A3.99 3.99 0 0 0 4 10c0 .73.2 1.41.54 2","key":"1p4srx"}]]);
export const ScanLine = createLucideIcon("scan-line", [["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2","key":"aa7l1z"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2","key":"4qcy5o"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2","key":"6vwrx8"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2","key":"ioqczr"}],["path",{"d":"M7 12h10","key":"b7w52i"}]]);
export const Search = createLucideIcon("search", [["path",{"d":"m21 21-4.34-4.34","key":"14j7rj"}],["circle",{"cx":"11","cy":"11","r":"8","key":"4ej97u"}]]);
export const Send = createLucideIcon("send", [["path",{"d":"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z","key":"1ffxy3"}],["path",{"d":"m21.854 2.147-10.94 10.939","key":"12cjpa"}]]);
export const Shell = createLucideIcon("shell", [["path",{"d":"M14 11a2 2 0 1 1-4 0 4 4 0 0 1 8 0 6 6 0 0 1-12 0 8 8 0 0 1 16 0 10 10 0 1 1-20 0 11.93 11.93 0 0 1 2.42-7.22 2 2 0 1 1 3.16 2.44","key":"1cn552"}]]);
export const ShieldCheck = createLucideIcon("shield-check", [["path",{"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z","key":"oel41y"}],["path",{"d":"m9 12 2 2 4-4","key":"dzmm74"}]]);
export const ShoppingBag = createLucideIcon("shopping-bag", [["path",{"d":"M16 10a4 4 0 0 1-8 0","key":"1ltviw"}],["path",{"d":"M3.103 6.034h17.794","key":"awc11p"}],["path",{"d":"M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z","key":"o988cm"}]]);
export const ShoppingBasket = createLucideIcon("shopping-basket", [["path",{"d":"m15 11-1 9","key":"5wnq3a"}],["path",{"d":"m19 11-4-7","key":"cnml18"}],["path",{"d":"M2 11h20","key":"3eubbj"}],["path",{"d":"m3.5 11 1.6 7.4a2 2 0 0 0 2 1.6h9.8a2 2 0 0 0 2-1.6l1.7-7.4","key":"yiazzp"}],["path",{"d":"M4.5 15.5h15","key":"13mye1"}],["path",{"d":"m5 11 4-7","key":"116ra9"}],["path",{"d":"m9 11 1 9","key":"1ojof7"}]]);
export const ShoppingCart = createLucideIcon("shopping-cart", [["circle",{"cx":"8","cy":"21","r":"1","key":"jimo8o"}],["circle",{"cx":"19","cy":"21","r":"1","key":"13723u"}],["path",{"d":"M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12","key":"9zh506"}]]);
export const SlidersHorizontal = createLucideIcon("sliders-horizontal", [["path",{"d":"M10 5H3","key":"1qgfaw"}],["path",{"d":"M12 19H3","key":"yhmn1j"}],["path",{"d":"M14 3v4","key":"1sua03"}],["path",{"d":"M16 17v4","key":"1q0r14"}],["path",{"d":"M21 12h-9","key":"1o4lsq"}],["path",{"d":"M21 19h-5","key":"1rlt1p"}],["path",{"d":"M21 5h-7","key":"1oszz2"}],["path",{"d":"M8 10v4","key":"tgpxqk"}],["path",{"d":"M8 12H3","key":"a7s4jb"}]]);
export const Sparkles = createLucideIcon("sparkles", [["path",{"d":"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z","key":"1s2grr"}],["path",{"d":"M20 2v4","key":"1rf3ol"}],["path",{"d":"M22 4h-4","key":"gwowj6"}],["circle",{"cx":"4","cy":"20","r":"2","key":"6kqj1y"}]]);
export const Sprout = createLucideIcon("sprout", [["path",{"d":"M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3","key":"139s4v"}],["path",{"d":"M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4","key":"1dlkgp"}],["path",{"d":"M5 21h14","key":"11awu3"}]]);
export const Square = createLucideIcon("square", [["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2","key":"afitv7"}]]);
export const Star = createLucideIcon("star", [["path",{"d":"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z","key":"r04s7s"}]]);
export const StickyNote = createLucideIcon("sticky-note", [["path",{"d":"M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z","key":"qazsjp"}],["path",{"d":"M15 3v4a2 2 0 0 0 2 2h4","key":"40519r"}]]);
export const Store = createLucideIcon("store", [["path",{"d":"M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5","key":"slp6dd"}],["path",{"d":"M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244","key":"o0xfot"}],["path",{"d":"M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05","key":"wn3emo"}]]);
export const Sun = createLucideIcon("sun", [["circle",{"cx":"12","cy":"12","r":"4","key":"4exip2"}],["path",{"d":"M12 2v2","key":"tus03m"}],["path",{"d":"M12 20v2","key":"1lh1kg"}],["path",{"d":"m4.93 4.93 1.41 1.41","key":"149t6j"}],["path",{"d":"m17.66 17.66 1.41 1.41","key":"ptbguv"}],["path",{"d":"M2 12h2","key":"1t8f8n"}],["path",{"d":"M20 12h2","key":"1q8mjw"}],["path",{"d":"m6.34 17.66-1.41 1.41","key":"1m8zz5"}],["path",{"d":"m19.07 4.93-1.41 1.41","key":"1shlcs"}]]);
export const Timer = createLucideIcon("timer", [["line",{"x1":"10","x2":"14","y1":"2","y2":"2","key":"14vaq8"}],["line",{"x1":"12","x2":"15","y1":"14","y2":"11","key":"17fdiu"}],["circle",{"cx":"12","cy":"14","r":"8","key":"1e1u0o"}]]);
export const Trash2 = createLucideIcon("trash-2", [["path",{"d":"M10 11v6","key":"nco0om"}],["path",{"d":"M14 11v6","key":"outv1u"}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6","key":"miytrc"}],["path",{"d":"M3 6h18","key":"d0wm0j"}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2","key":"e791ji"}]]);
export const TrendingDown = createLucideIcon("trending-down", [["path",{"d":"M16 17h6v-6","key":"t6n2it"}],["path",{"d":"m22 17-8.5-8.5-5 5L2 7","key":"x473p"}]]);
export const TriangleAlert = createLucideIcon("triangle-alert", [["path",{"d":"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3","key":"wmoenq"}],["path",{"d":"M12 9v4","key":"juzpu7"}],["path",{"d":"M12 17h.01","key":"p32p05"}]]);
export const Undo2 = createLucideIcon("undo-2", [["path",{"d":"M9 14 4 9l5-5","key":"102s5s"}],["path",{"d":"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11","key":"f3b9sd"}]]);
export const User = createLucideIcon("user", [["path",{"d":"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2","key":"975kel"}],["circle",{"cx":"12","cy":"7","r":"4","key":"17ys0d"}]]);
export const UserRound = createLucideIcon("user-round", [["circle",{"cx":"12","cy":"8","r":"5","key":"1hypcn"}],["path",{"d":"M20 21a8 8 0 0 0-16 0","key":"rfgkzh"}]]);
export const Users = createLucideIcon("users", [["path",{"d":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2","key":"1yyitq"}],["path",{"d":"M16 3.128a4 4 0 0 1 0 7.744","key":"16gr8j"}],["path",{"d":"M22 21v-2a4 4 0 0 0-3-3.87","key":"kshegd"}],["circle",{"cx":"9","cy":"7","r":"4","key":"nufk8"}]]);
export const Utensils = createLucideIcon("utensils", [["path",{"d":"M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2","key":"cjf0a3"}],["path",{"d":"M7 2v20","key":"1473qp"}],["path",{"d":"M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7","key":"j28e5"}]]);
export const UtensilsCrossed = createLucideIcon("utensils-crossed", [["path",{"d":"m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8","key":"n7qcjb"}],["path",{"d":"M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7","key":"d0u48b"}],["path",{"d":"m2.1 21.8 6.4-6.3","key":"yn04lh"}],["path",{"d":"m19 5-7 7","key":"194lzd"}]]);
export const Volume2 = createLucideIcon("volume-2", [["path",{"d":"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z","key":"uqj9uw"}],["path",{"d":"M16 9a5 5 0 0 1 0 6","key":"1q6k2b"}],["path",{"d":"M19.364 18.364a9 9 0 0 0 0-12.728","key":"ijwkga"}]]);
export const VolumeX = createLucideIcon("volume-x", [["path",{"d":"M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z","key":"uqj9uw"}],["line",{"x1":"22","x2":"16","y1":"9","y2":"15","key":"1ewh16"}],["line",{"x1":"16","x2":"22","y1":"9","y2":"15","key":"5ykzw1"}]]);
export const Wallet = createLucideIcon("wallet", [["path",{"d":"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1","key":"18etb6"}],["path",{"d":"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4","key":"xoc0q4"}]]);
export const Wheat = createLucideIcon("wheat", [["path",{"d":"M2 22 16 8","key":"60hf96"}],["path",{"d":"M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z","key":"1rdhi6"}],["path",{"d":"M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z","key":"1sdzmb"}],["path",{"d":"M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z","key":"eoatbi"}],["path",{"d":"M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4Z","key":"19rau1"}],["path",{"d":"M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z","key":"tc8ph9"}],["path",{"d":"M15.47 13.47 17 15l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z","key":"2m8kc5"}],["path",{"d":"M19.47 9.47 21 11l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L13 11l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z","key":"vex3ng"}]]);
export const WheatOff = createLucideIcon("wheat-off", [["path",{"d":"m2 22 10-10","key":"28ilpk"}],["path",{"d":"m16 8-1.17 1.17","key":"1qqm82"}],["path",{"d":"M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z","key":"1rdhi6"}],["path",{"d":"m8 8-.53.53a3.5 3.5 0 0 0 0 4.94L9 15l1.53-1.53c.55-.55.88-1.25.98-1.97","key":"4wz8re"}],["path",{"d":"M10.91 5.26c.15-.26.34-.51.56-.73L13 3l1.53 1.53a3.5 3.5 0 0 1 .28 4.62","key":"rves66"}],["path",{"d":"M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4Z","key":"19rau1"}],["path",{"d":"M11.47 17.47 13 19l-1.53 1.53a3.5 3.5 0 0 1-4.94 0L5 19l1.53-1.53a3.5 3.5 0 0 1 4.94 0Z","key":"tc8ph9"}],["path",{"d":"m16 16-.53.53a3.5 3.5 0 0 1-4.94 0L9 15l1.53-1.53a3.49 3.49 0 0 1 1.97-.98","key":"ak46r"}],["path",{"d":"M18.74 13.09c.26-.15.51-.34.73-.56L21 11l-1.53-1.53a3.5 3.5 0 0 0-4.62-.28","key":"1tw520"}],["line",{"x1":"2","x2":"22","y1":"2","y2":"22","key":"a6p6uj"}]]);
export const X = createLucideIcon("x", [["path",{"d":"M18 6 6 18","key":"1bl5f8"}],["path",{"d":"m6 6 12 12","key":"d8bk6v"}]]);
