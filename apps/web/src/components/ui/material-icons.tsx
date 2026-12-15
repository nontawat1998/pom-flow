import type { CSSProperties, HTMLAttributes } from "react";
type IconProps = HTMLAttributes<HTMLSpanElement> & { size?: number | string };
function icon(name: string) {
  return function MaterialIcon({
    size,
    className = "",
    style,
    ...props
  }: IconProps) {
    const match = className.match(/(?:^|\s)size-(\d+(?:\.\d+)?)(?:\s|$)/);
    const pixels = size ?? (match ? Number(match[1]) * 4 : 20);
    return (
      <span
        {...props}
        data-material-icon={name}
        aria-hidden="true"
        className={"material-symbols-outlined " + className}
        style={
          {
            fontSize: pixels,
            width: pixels,
            height: pixels,
            ...style,
          } as CSSProperties
        }
      >
        {name}
      </span>
    );
  };
}
export const Archive = icon("archive");
export const ArrowRight = icon("arrow_forward");
export const Building2 = icon("apartment");
export const CalendarDays = icon("calendar_month");
export const Check = icon("done");
export const CheckIcon = icon("done");
export const ChevronDown = icon("expand_more");
export const ChevronDownIcon = icon("expand_more");
export const ChevronLeftIcon = icon("chevron_left");
export const ChevronRight = icon("chevron_right");
export const ChevronRightIcon = icon("chevron_right");
export const CircleIcon = icon("circle");
export const Clock = icon("schedule");
export const Coins = icon("payments");
export const CreditCard = icon("credit_card");
export const Download = icon("download");
export const Ellipsis = icon("more_horiz");
export const FileDown = icon("file_download");
export const FileText = icon("description");
export const Folder = icon("folder");
export const GitBranch = icon("account_tree");
export const Globe = icon("public");
export const Home = icon("home");
export const Layers = icon("layers");
export const LogOut = icon("logout");
export const Menu = icon("menu");
export const MoreHorizontalIcon = icon("more_horiz");
export const PanelLeftIcon = icon("menu_open");
export const Pencil = icon("edit");
export const Plus = icon("add");
export const Search = icon("search");
export const SearchIcon = Search;
export const Send = icon("send");
export const Settings = icon("settings");
export const ShoppingBasket = icon("shopping_basket");
export const Trash2 = icon("delete");
export const Undo2 = icon("undo");
export const Users = icon("group");
export const X = icon("close");
export const XIcon = icon("close");

export const Signature = icon("draw");
export const ManageMember = icon("manage_accounts");
export const SuspendMember = icon("person_off");
export const ActivateMember = icon("how_to_reg");
