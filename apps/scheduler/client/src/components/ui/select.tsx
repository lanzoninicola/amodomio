import * as SelectPrimitive from '@radix-ui/react-select';
import {Check,ChevronDown} from 'lucide-react';
import {twMerge} from 'tailwind-merge';

// shadcn/ui Select, composed with Radix for keyboard navigation and focus management.
export function Select({value,onValueChange,options,className,'aria-label':label}:{value:string;onValueChange:(value:string)=>void;options:{value:string;label:string}[];className?:string;'aria-label':string}) {
  return <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
    <SelectPrimitive.Trigger aria-label={label} className={twMerge('flex w-full items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500',className)}>
      <SelectPrimitive.Value/><SelectPrimitive.Icon><ChevronDown size={15}/></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
    <SelectPrimitive.Portal><SelectPrimitive.Content position="popper" className="z-50 max-h-80 min-w-[var(--radix-select-trigger-width)] overflow-auto rounded-md border border-slate-200 bg-white p-1 text-slate-900 shadow-md dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
      <SelectPrimitive.Viewport>{options.map(option=><SelectPrimitive.Item key={option.value} value={option.value} className="relative flex cursor-default select-none items-center rounded-sm py-2 pl-8 pr-3 text-sm outline-none focus:bg-slate-100 dark:focus:bg-slate-800">
        <span className="absolute left-2"><SelectPrimitive.ItemIndicator><Check size={14}/></SelectPrimitive.ItemIndicator></span><SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
      </SelectPrimitive.Item>)}</SelectPrimitive.Viewport>
    </SelectPrimitive.Content></SelectPrimitive.Portal>
  </SelectPrimitive.Root>;
}
