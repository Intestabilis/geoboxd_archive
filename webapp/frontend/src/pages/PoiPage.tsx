import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchPoiById } from "../api/pois.ts";
import {
  fetchPoiInteractions,
  saveInteraction,
  deletePoiReview,
} from "../api/interactions.ts";
import { useAuth } from "../context/AuthContext.tsx";
import {
  CATEGORY_LABELS,
  CATEGORY_COLORS,
  EFFORT_LABELS,
} from "../components/Map/PoiFiltersBar.tsx";
import { Button } from "../components/ui/button.tsx";
import {
  Star,
  MapPin,
  Clock,
  Building2,
  Trees,
  Bookmark,
  BookmarkCheck,
  Trash2,
  ArrowLeft,
  BarChart3,
  MessageSquareText,
  Tag,
  Sparkles,
  Navigation,
} from "lucide-react";

const QUALITY_TIER_LABELS: Record<number, string> = {
  1: "Національна пам'ятка (Tier 1)",
  2: "Визначна локація (Tier 2)",
  3: "Локальна пам'ятка (Tier 3)",
};

export const PoiPage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [rating, setRating] = useState<number>(0);
  const [reviewText, setReviewText] = useState<string>("");
  const [inTravelList, setInTravelList] = useState<boolean>(false);

  const {
    data: poi,
    isLoading: isPoiLoading,
    isError,
  } = useQuery({
    queryKey: ["poi", id],
    queryFn: () => fetchPoiById(id!),
    enabled: !!id,
  });

  const { data: interactionsData } = useQuery({
    queryKey: ["poi-interactions", id],
    queryFn: () => fetchPoiInteractions(id!),
    enabled: !!id,
  });

  useEffect(() => {
    if (interactionsData?.my_interaction) {
      setRating(interactionsData.my_interaction.rating || 0);
      setReviewText(interactionsData.my_interaction.comment || "");
      setInTravelList(interactionsData.my_interaction.in_travel_list);
    } else {
      setRating(0);
      setReviewText("");
      setInTravelList(false);
    }
  }, [interactionsData, id]);

  const hasSavedReview =
    Boolean(
      interactionsData?.my_interaction?.rating !== null &&
      interactionsData?.my_interaction?.rating !== undefined,
    ) || Boolean(interactionsData?.my_interaction?.comment);

  const saveMutation = useMutation({
    mutationFn: saveInteraction,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["poi-interactions", id] });
      queryClient.invalidateQueries({ queryKey: ["my-activity"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deletePoiReview(id!),
    onSuccess: () => {
      setRating(0);
      setReviewText("");
      queryClient.invalidateQueries({ queryKey: ["poi-interactions", id] });
      queryClient.invalidateQueries({ queryKey: ["my-activity"] });
    },
  });

  const handleSaveReview = () => {
    if (!id) return;
    saveMutation.mutate({
      poi_id: id,
      rating: rating > 0 ? rating : null,
      comment: reviewText.trim() || null,
    });
  };

  const handleToggleTravelList = () => {
    if (!id) return;
    const nextState = !inTravelList;
    setInTravelList(nextState);
    saveMutation.mutate({
      poi_id: id,
      in_travel_list: nextState,
    });
  };

  // Перехід на мапу з автоматичним перельотом до координат цього об'єкта
  const handleShowOnMap = () => {
    if (!poi) return;
    const params = new URLSearchParams({
      poiId: poi.id,
      lat: String(poi.lat),
      lng: String(poi.lng),
    });
    if (poi.region_name) {
      params.set("region", poi.region_name);
    }
    navigate(`/map?${params.toString()}`);
  };

  // Дані для кривої оцінок (Letterboxd style)
  const histogramData = useMemo(() => {
    const dist = interactionsData?.stats?.rating_distribution || {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };
    const maxCount = Math.max(...Object.values(dist), 1);
    return { dist, maxCount };
  }, [interactionsData]);

  // Автоматичні та зарезервовані семантичні теги локації
  const poiTags = useMemo(() => {
    if (!poi) return [];
    const tags: string[] = [];
    tags.push(CATEGORY_LABELS[poi.primary_category] || poi.primary_category);
    tags.push(poi.is_indoor === 1 ? "У приміщенні" : "Просто неба");
    if (poi.effort_level === "low") tags.push("Швидкий огляд");
    if (poi.effort_level === "medium") tags.push("Прогулянка 1–2 год");
    if (poi.effort_level === "high") tags.push("Тривала екскурсія");
    if (poi.quality_tier === 1) tags.push("Спадщина Вікіпедії");
    if (poi.popularity_score >= 0.7) tags.push("Топ-локація регіону");
    return tags;
  }, [poi]);

  if (isPoiLoading) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted-foreground animate-pulse">
        Завантаження сторінки локації...
      </div>
    );
  }

  if (isError || !poi) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4 p-8">
        <h2 className="text-xl font-bold">Локацію не знайдено</h2>
        <Button asChild variant="outline" className="shadow-none">
          <Link to="/map">Повернутися на мапу</Link>
        </Button>
      </div>
    );
  }

  const placeholderUrl = `https://placehold.co/800x500/2c3e50/ffffff?text=${encodeURIComponent(
    poi.name,
  )}`;
  const categoryColor = CATEGORY_COLORS[poi.primary_category] || "#0284c7";
  const isBusy = saveMutation.isPending || deleteMutation.isPending;

  return (
    <div className="flex-1 overflow-y-auto bg-muted/20">
      <div className="max-w-6xl mx-auto p-6 md:p-8 flex flex-col gap-8">
        {/* Верхня навігаційна панель */}
        <div className="flex items-center justify-between">
          <Button
            variant="ghost"
            className="shadow-none -ml-3 text-muted-foreground hover:text-foreground"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft className="w-4 h-4 mr-2" />
            Назад
          </Button>

          <Button
            variant="outline"
            className="shadow-none"
            onClick={handleShowOnMap}
          >
            <Navigation className="w-4 h-4 mr-2 text-primary" />
            Показати на мапі
          </Button>
        </div>

        {/* Основна 3-колонкова сітка в стилі Letterboxd */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* ЛІВА КОЛОНКА (4/12): Постер, метадані та швидка статистика */}
          <div className="lg:col-span-4 flex flex-col gap-4">
            <div className="w-full aspect-4/3 rounded-xl overflow-hidden border bg-muted shadow-xs relative">
              <img
                src={poi.photo_url || placeholderUrl}
                alt={poi.name}
                className="w-full h-full object-cover"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = placeholderUrl;
                }}
              />
              <span
                className="absolute top-3 left-3 text-white px-3 py-1 rounded-full text-xs font-semibold shadow-sm"
                style={{ backgroundColor: categoryColor }}
              >
                {CATEGORY_LABELS[poi.primary_category] || poi.primary_category}
              </span>
            </div>

            {/* Міні-картка популярності та присутності в списках */}
            <div className="bg-card border rounded-xl p-4 grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-lg font-bold">
                  {interactionsData?.stats?.ratings_count || 0}
                </div>
                <div className="text-[11px] text-muted-foreground uppercase tracking-wider">
                  Оцінок
                </div>
              </div>
              <div className="border-x">
                <div className="text-lg font-bold">
                  {interactionsData?.stats?.travel_list_count || 0}
                </div>
                <div className="text-[11px] text-muted-foreground uppercase tracking-wider">
                  У списках
                </div>
              </div>
              <div>
                <div className="text-lg font-bold text-primary">
                  {Math.round((poi.popularity_score || 0) * 100)}%
                </div>
                <div className="text-[11px] text-muted-foreground uppercase tracking-wider">
                  Відомість
                </div>
              </div>
            </div>

            {/* Географічні деталі */}
            <div className="bg-card border rounded-xl p-4 flex flex-col gap-2.5 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Статус об'єкта:</span>
                <span className="font-medium text-foreground">
                  {QUALITY_TIER_LABELS[poi.quality_tier] ||
                    "Туристична локація"}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Координати:</span>
                <span className="font-mono text-foreground">
                  {poi.lat?.toFixed(4)}, {poi.lng?.toFixed(4)}
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="w-full mt-1 shadow-none"
                onClick={handleShowOnMap}
              >
                <MapPin className="w-3.5 h-3.5 mr-1.5" />
                Перелетіти до точки на мапі
              </Button>
            </div>
          </div>

          {/* ЦЕНТРАЛЬНА КОЛОНКА (5/12): Опис, характеристики та зарезервований блок тегів */}
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div>
              {poi.region_name && (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-primary mb-2">
                  <MapPin className="w-3.5 h-3.5" />
                  {poi.region_name}
                </div>
              )}
              <h1 className="text-3xl font-bold leading-tight mb-3">
                {poi.name}
              </h1>

              <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 bg-muted px-2.5 py-1 rounded-md text-foreground">
                  {poi.is_indoor === 1 ? (
                    <>
                      <Building2 className="w-3.5 h-3.5 text-primary" />У
                      приміщенні
                    </>
                  ) : (
                    <>
                      <Trees className="w-3.5 h-3.5 text-emerald-600" />
                      Просто неба
                    </>
                  )}
                </span>
                {poi.effort_level && (
                  <span className="inline-flex items-center gap-1.5 bg-muted px-2.5 py-1 rounded-md text-foreground">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    {EFFORT_LABELS[poi.effort_level] || poi.effort_level}
                  </span>
                )}
              </div>
            </div>

            {/* Основний енциклопедичний опис */}
            <div className="bg-card border rounded-xl p-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                Про локацію
              </h3>
              <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">
                {poi.description && poi.description.trim() !== ""
                  ? poi.description
                  : poi.ml_text && poi.ml_text.trim() !== ""
                    ? poi.ml_text
                    : "Детальний опис для цієї локації наразі формується."}
              </p>
            </div>

            {/* Секція семантичних тегів та атрибутів (зарезервоване місце під майбутні теги) */}
            <div className="bg-card border rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Tag className="w-3.5 h-3.5 text-primary" />
                  <span>Теги та особливості</span>
                </div>
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-primary" />
                  Семантичний профіль
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {poiTags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs bg-muted/70 hover:bg-muted text-foreground px-2.5 py-1 rounded-md border transition-colors"
                  >
                    #{tag}
                  </span>
                ))}
                <span className="text-xs border border-dashed text-muted-foreground px-2.5 py-1 rounded-md">
                  + Додати тег (незабаром)
                </span>
              </div>
            </div>
          </div>

          {/* ПРАВА КОЛОНКА (3/12): Панель оцінювання та крива рейтингів Letterboxd */}
          <div className="lg:col-span-3 flex flex-col gap-6">
            {/* Крива розподілу оцінок */}
            <div className="bg-card border rounded-xl p-5">
              <div className="flex items-center justify-between border-b pb-3 mb-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <BarChart3 className="w-4 h-4 text-primary" />
                  Рейтинг
                </span>
                <div className="flex items-center gap-1 font-bold text-lg">
                  <Star className="w-4 h-4 fill-primary text-primary" />
                  <span>{interactionsData?.stats?.avg_rating ?? "—"}</span>
                </div>
              </div>

              <div className="h-28 flex items-end justify-between gap-2 pt-2 px-1">
                {[1, 2, 3, 4, 5].map((star) => {
                  const count = histogramData.dist[star] || 0;
                  const total = interactionsData?.stats?.ratings_count || 0;
                  const heightPct =
                    total > 0
                      ? Math.max(
                          (count / histogramData.maxCount) * 100,
                          count > 0 ? 14 : 5,
                        )
                      : 5;

                  return (
                    <div
                      key={star}
                      className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end group"
                    >
                      <span className="text-[10px] text-muted-foreground">
                        {count}
                      </span>
                      <div className="w-full bg-muted/50 rounded-t h-full flex items-end overflow-hidden">
                        <div
                          className="w-full bg-primary/80 group-hover:bg-primary transition-all duration-300 rounded-t"
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {star}★
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Панель взаємодії користувача */}
            {user ? (
              <div className="bg-card border rounded-xl p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {hasSavedReview ? "Ваш запис" : "Оцінити місце"}
                  </span>
                  <div
                    className="flex gap-1"
                    onMouseLeave={() => setHoveredStar(0)}
                  >
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-5 h-5 cursor-pointer transition-colors ${
                          (hoveredStar || rating) >= star
                            ? "fill-primary text-primary"
                            : "text-muted-foreground/30 hover:text-primary/50"
                        }`}
                        onMouseEnter={() => setHoveredStar(star)}
                        onClick={() => setRating(star)}
                      />
                    ))}
                  </div>
                </div>

                <textarea
                  className="w-full h-28 p-3 text-sm bg-background border rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-primary/50"
                  placeholder="Напишіть рецензію або нотатки про відвідування..."
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                />

                <div className="flex flex-col gap-2">
                  <div className="flex gap-2">
                    <Button
                      className="flex-1 shadow-none"
                      disabled={isBusy || (rating === 0 && !reviewText.trim())}
                      onClick={handleSaveReview}
                    >
                      {saveMutation.isPending
                        ? "Збереження..."
                        : "Зберегти відгук"}
                    </Button>
                    {hasSavedReview && (
                      <Button
                        variant="outline"
                        size="icon"
                        className="shadow-none text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                        disabled={isBusy}
                        onClick={() => deleteMutation.mutate()}
                        title="Видалити оцінку та відгук"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    )}
                  </div>

                  <Button
                    variant={inTravelList ? "secondary" : "outline"}
                    className="w-full shadow-none"
                    disabled={isBusy}
                    onClick={handleToggleTravelList}
                  >
                    {inTravelList ? (
                      <>
                        <BookmarkCheck className="w-4 h-4 mr-2 text-primary" />У
                        вашому Travel List
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-4 h-4 mr-2" />
                        Додати в Travel List
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="bg-card border border-dashed rounded-xl p-5 text-center">
                <p className="text-xs text-muted-foreground mb-3">
                  Увійдіть в акаунт, щоб оцінити цю локацію або додати її до
                  свого Travel List.
                </p>
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="w-full shadow-none"
                >
                  <Link to="/login">Увійти в акаунт</Link>
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* НИЖНЯ СЕКЦІЯ: Повний список рецензій спільноти */}
        <section className="bg-card border rounded-xl p-6">
          <div className="flex items-center gap-2 border-b pb-4 mb-5">
            <MessageSquareText className="w-5 h-5 text-primary" />
            <h2 className="font-bold text-lg">
              Відгуки мандрівників ({interactionsData?.reviews?.length || 0})
            </h2>
          </div>

          {!interactionsData?.reviews?.length ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              Поки що ніхто не залишив текстового відгуку про це місце. Станьте
              першим!
            </div>
          ) : (
            <div className="divide-y">
              {interactionsData.reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="py-4 first:pt-0 last:pb-0 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-sm">
                        {rev.username}
                      </span>
                      {rev.rating && (
                        <div className="flex items-center gap-0.5 text-primary">
                          {Array.from({ length: rev.rating }).map((_, idx) => (
                            <Star
                              key={idx}
                              className="w-3.5 h-3.5 fill-current"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {new Date(rev.updated_at).toLocaleDateString("uk-UA", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                  </div>
                  {rev.comment && (
                    <p className="text-sm text-foreground/90 leading-relaxed">
                      {rev.comment}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
