import { useState, useMemo } from "react";
import { Navigate, Link } from "react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext.tsx";
import { fetchMyActivity, saveInteraction } from "../api/interactions.ts";
import { CATEGORY_LABELS } from "../components/Map/PoiFiltersBar.tsx";
import { Button } from "../components/ui/button.tsx";
import {
  UserCircle,
  Star,
  Bookmark,
  MessageSquareText,
  MapPin,
  Compass,
  Trash2,
  BarChart3,
} from "lucide-react";

interface ActivityItem {
  id: string;
  poi_id: string;
  rating: number | null;
  comment: string | null;
  in_travel_list: boolean;
  updated_at: string;
  poi_name: string;
  primary_category: string;
  region_name: string;
}

interface MyActivityResponse {
  reviews: ActivityItem[];
  travel_list: ActivityItem[];
}

export const ProfilePage = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"reviews" | "travel_list">(
    "reviews",
  );

  const { data, isLoading } = useQuery<MyActivityResponse>({
    queryKey: ["my-activity"],
    queryFn: fetchMyActivity,
    enabled: !!user,
  });

  const removeFromTravelListMutation = useMutation({
    mutationFn: (poiId: string) =>
      saveInteraction({ poi_id: poiId, in_travel_list: false }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["my-activity"] });
    },
  });

  // Обчислення статистики та кривої оцінок (Letterboxd style)
  const ratingStats = useMemo(() => {
    const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let totalRated = 0;
    let sum = 0;

    if (data?.reviews) {
      data.reviews.forEach((item) => {
        if (item.rating && item.rating >= 1 && item.rating <= 5) {
          counts[item.rating] = (counts[item.rating] || 0) + 1;
          totalRated += 1;
          sum += item.rating;
        }
      });
    }

    const maxCount = Math.max(...Object.values(counts), 1);
    const avg = totalRated > 0 ? (sum / totalRated).toFixed(1) : "—";

    return { counts, totalRated, maxCount, avg };
  }, [data]);

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="flex-1 overflow-y-auto bg-muted/20">
      <div className="max-w-5xl mx-auto p-6 md:p-8 flex flex-col gap-8">
        {/* Шапка профілю та коротка статистика */}
        <section className="bg-card border rounded-xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <UserCircle className="w-10 h-10" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{user.username}</h1>
              <p className="text-sm text-muted-foreground">{user.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-6 border-t md:border-t-0 pt-4 md:pt-0 w-full md:w-auto justify-around md:justify-end">
            <div className="text-center">
              <div className="text-2xl font-bold">
                {data?.reviews?.length || 0}
              </div>
              <div className="text-xs text-muted-foreground uppercase tracking-wider">
                Відвідано
              </div>
            </div>
            <div className="h-8 w-px bg-border" />
            <div className="text-center">
              <div className="text-2xl font-bold">{ratingStats.avg}</div>
              <div className="text-xs text-muted-foreground uppercase tracking-wider">
                Сер. оцінка
              </div>
            </div>
            <div className="h-8 w-px bg-border" />
            <div className="text-center">
              <div className="text-2xl font-bold">
                {data?.travel_list?.length || 0}
              </div>
              <div className="text-xs text-muted-foreground uppercase tracking-wider">
                Travel List
              </div>
            </div>
          </div>
        </section>

        {/* Основна сітка: ліворуч активність, праворуч гістограма оцінок */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Ліва колонка (2/3): Вкладки Відгуки та Travel List */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b pb-2">
              <Button
                variant={activeTab === "reviews" ? "default" : "ghost"}
                className="shadow-none"
                onClick={() => setActiveTab("reviews")}
              >
                <MessageSquareText className="w-4 h-4 mr-2" />
                Активність та відгуки ({data?.reviews?.length || 0})
              </Button>
              <Button
                variant={activeTab === "travel_list" ? "default" : "ghost"}
                className="shadow-none"
                onClick={() => setActiveTab("travel_list")}
              >
                <Bookmark className="w-4 h-4 mr-2" />
                Travel List ({data?.travel_list?.length || 0})
              </Button>
            </div>

            {isLoading ? (
              <div className="py-12 text-center text-muted-foreground animate-pulse">
                Завантаження профілю...
              </div>
            ) : activeTab === "reviews" ? (
              !data?.reviews?.length ? (
                <div className="bg-card border border-dashed rounded-xl p-10 text-center">
                  <p className="text-sm text-muted-foreground mb-4">
                    Ви ще не оцінили жодної локації. Перейдіть на мапу, щоб
                    залишити перший відгук!
                  </p>
                  <Button asChild variant="outline" className="shadow-none">
                    <Link to="/map">Перейти до мапи</Link>
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {data.reviews.map((item) => (
                    <div
                      key={item.id}
                      className="bg-card border rounded-xl p-4 flex flex-col gap-2 transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <Link
                            to={`/poi/${item.poi_id}`}
                            className="font-semibold text-base hover:text-primary transition-colors"
                          >
                            {item.poi_name}
                          </Link>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                            <span className="inline-flex items-center gap-1">
                              <Compass className="w-3 h-3" />
                              {CATEGORY_LABELS[item.primary_category] ||
                                item.primary_category}
                            </span>
                            {item.region_name && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3" />
                                {item.region_name}
                              </span>
                            )}
                          </div>
                        </div>

                        {item.rating && (
                          <div className="flex items-center gap-0.5 text-primary shrink-0">
                            {Array.from({ length: item.rating }).map(
                              (_, idx) => (
                                <Star
                                  key={idx}
                                  className="w-4 h-4 fill-current"
                                />
                              ),
                            )}
                          </div>
                        )}
                      </div>

                      {item.comment && (
                        <p className="text-sm text-foreground/90 bg-muted/40 p-3 rounded-lg mt-1 leading-relaxed">
                          {item.comment}
                        </p>
                      )}

                      <span className="text-[11px] text-muted-foreground self-end">
                        {new Date(item.updated_at).toLocaleDateString("uk-UA", {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : !data?.travel_list?.length ? (
              <div className="bg-card border border-dashed rounded-xl p-10 text-center">
                <p className="text-sm text-muted-foreground mb-4">
                  Ваш список запланованих подорожей порожній.
                </p>
                <Button asChild variant="outline" className="shadow-none">
                  <Link to="/map">Знайти цікаві місця</Link>
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.travel_list.map((item) => (
                  <div
                    key={item.id}
                    className="bg-card border rounded-xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <Link
                        to={`/poi/${item.poi_id}`}
                        className="font-semibold text-base hover:text-primary transition-colors line-clamp-1"
                      >
                        {item.poi_name}
                      </Link>
                      <div className="flex flex-col gap-1 text-xs text-muted-foreground mt-1.5">
                        <span className="inline-flex items-center gap-1">
                          <Compass className="w-3 h-3" />
                          {CATEGORY_LABELS[item.primary_category] ||
                            item.primary_category}
                        </span>
                        {item.region_name && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {item.region_name}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t">
                      <span className="text-[11px] text-muted-foreground">
                        Додано{" "}
                        {new Date(item.updated_at).toLocaleDateString("uk-UA")}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive shadow-none"
                        onClick={() =>
                          removeFromTravelListMutation.mutate(item.poi_id)
                        }
                        title="Прибрати зі списку"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Права колонка (1/3): Розподіл оцінок у стилі Letterboxd */}
          <aside className="bg-card border rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <BarChart3 className="w-4 h-4 text-primary" />
                <span>Розподіл оцінок</span>
              </div>
              <span className="text-xs text-muted-foreground">
                {ratingStats.totalRated} оцінок
              </span>
            </div>

            <div className="h-36 flex items-end justify-between gap-3 pt-4 px-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const count = ratingStats.counts[star] || 0;
                const heightPercent =
                  ratingStats.totalRated > 0
                    ? Math.max(
                        (count / ratingStats.maxCount) * 100,
                        count > 0 ? 12 : 4,
                      )
                    : 4;

                return (
                  <div
                    key={star}
                    className="flex-1 flex flex-col items-center gap-2 h-full justify-end group"
                  >
                    <span className="text-[11px] text-muted-foreground font-medium">
                      {count}
                    </span>
                    <div className="w-full bg-muted/50 rounded-t-md h-full flex items-end overflow-hidden">
                      <div
                        className="w-full bg-primary/80 group-hover:bg-primary transition-all duration-300 rounded-t-md"
                        style={{ height: `${heightPercent}%` }}
                      />
                    </div>
                    <div className="flex items-center gap-0.5 text-xs font-medium text-muted-foreground">
                      <span>{star}</span>
                      <Star className="w-3 h-3 fill-primary text-primary" />
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
