"use client";

import { ComponentProps } from "react";

import {
  Command,
  LayoutDashboard,
  Package,
  PawPrint,
  ReceiptText,
  Settings2,
} from "lucide-react";

import { NavMain, NavUser } from "./";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui";

const data = {
  user: {
    name: "Системний адміністратор",
    email: "admin@natureark.zoo",
    avatar: "",
  },
  navMain: [
    {
      title: "Огляд",
      url: "/dashboard",
      icon: LayoutDashboard,
      isActive: true,
    },
    {
      title: "Управління зоопарком",
      url: "/dashboard/animals",
      icon: PawPrint,
      isActive: true,
      items: [
        {
          title: "Каталог тварин",
          url: "/dashboard/animals",
        },
        {
          title: "Вольєри та сектори",
          url: "/dashboard/enclosures",
        },
        {
          title: "Норми харчування",
          url: "/dashboard/diets",
        },
      ],
    },
    {
      title: "Склад та запаси",
      url: "/dashboard/inventory",
      icon: Package,
      isActive: true,
      items: [
        {
          title: "Облік запасів та ціни",
          url: "/dashboard/inventory",
        },
        {
          title: "Склади та зони зберігання",
          url: "/dashboard/warehouses",
        },
      ],
    },
    {
      title: "Фінанси та ШІ",
      url: "/dashboard/expenses",
      icon: ReceiptText,
      isActive: true,
      items: [
        {
          title: "Витрати та накладні",
          url: "/dashboard/expenses",
        },
        {
          title: "Прогнозування бюджету",
          url: "/dashboard/forecast",
        },
        {
          title: "ШІ-аналітика та аудит",
          url: "/dashboard/analytics",
        },
      ],
    },
    {
      title: "Система",
      url: "/dashboard/settings",
      icon: Settings2,
      isActive: true,
      items: [
        /*{
          title: "Користувачі та ролі",
          url: "/dashboard/users",
        },*/
        {
          title: "Налаштування",
          url: "/dashboard/settings",
        },
      ],
    },
  ],
};

export function AppSidebar({ ...props }: ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar
      className="top-(--header-height) h-[calc(100svh-var(--header-height))]!"
      {...props}
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <a href="#">
                <div className="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
                  <Command className="size-4" />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">Nature Ark</span>
                </div>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={data.navMain} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={data.user} />
      </SidebarFooter>
    </Sidebar>
  );
}
