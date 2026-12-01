
"use client";

import { useEffect } from "react";
import { useItemGroups } from "../hooks/useItemGroups";

interface CategoryTabsProps {
  selectedCategory: string;
  onCategoryChange: (category: string) => void;
  isMobile?: boolean;
}

export default function CategoryTabs({
  selectedCategory,
  onCategoryChange,
  isMobile = false,
}: CategoryTabsProps) {
  const { data, error } = useItemGroups();

  useEffect(() => {
    if (data && selectedCategory !== "all" && !data.groups.some(group => group.id === selectedCategory)) {
      onCategoryChange("all");
    }
  }, [data, selectedCategory, onCategoryChange]);

  if (error) return <p role="status" className="py-2 text-sm text-red-600 dark:text-red-300">{error}</p>;
  if (!data) return <p role="status" className="py-2 text-sm text-slate-600 dark:text-slate-300">Loading item groups…</p>;

  const categories = [
    { id: "all", name: "All Items", count: data.total_items },
    ...data.groups,
  ];

  return (
    <div className="flex gap-2 overflow-x-auto py-2 scrollbar-hide">
      {categories.map((category) => (
        <button
          key={category.id}
          onClick={() => onCategoryChange(category.id)}
          aria-pressed={selectedCategory === category.id}
          className={`flex items-center justify-center px-3 py-2 rounded-xl whitespace-nowrap transition-all duration-200 flex-shrink-0 min-w-fit ${
            selectedCategory === category.id
              ? "bg-beveren-50 dark:bg-beveren-900/20 text-beveren-700 dark:text-beveren-300 border border-beveren-200 dark:border-beveren-800 shadow-sm"
              : "bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-700"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className={`font-semibold ${isMobile ? "text-xs" : "text-sm"}`}>
              {category.name}
            </span>
            <span className="rounded-full bg-slate-100 px-1.5 text-xs font-medium tabular-nums text-slate-600 dark:bg-slate-700 dark:text-slate-200">
              {category.count}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
}
