import { useState, useEffect } from "react";
import { Link } from "react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchPoiById } from "../../api/pois.ts";
import {
  fetchPoiInteractions,
  saveInteraction,
  deletePoiReview,
} from "../../api/interactions.ts";
import { useAuth } from "../../context/AuthContext.tsx";
import { Button } from "../ui/button.tsx";
import {
  Star,
  ExternalLink,
  X,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  MessageSquareText,
  Trash2,
} from "lucide-react";

import { CATEGORY_LABELS, EFFORT_LABELS } from "./PoiFiltersBar.tsx";

interface PoiDetailsPanelProps {
  poiId: string;
  hasActiveRecommendations: boolean;
  onClose: () => void;
}

export const PoiDetailsPanel = ({
  poiId,
  hasActiveRecommendations,
  onClose,
}: PoiDetailsPanelProps) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [hoveredStar, setHoveredStar] = useState<number>(0);
  const [rating, setRating] = useState<number>(0);
  const [reviewText, setReviewText] = useState("");
  const [inTravelList, setInTravelList] = useState<boolean>(false);

  const { data: poiDetails, isLoading: isPoiLoading } = useQuery({
    queryKey: ["poi", poiId],
    queryFn: () => fetchPoiById(poiId),
  });

  const { data: interactionsData } = useQuery({
    queryKey: ["poi-interactions", poiId],
    queryFn: () => fetchPoiInteractions(poiId),
  });

  const hasSavedReview =
    Boolean(
      interactionsData?.my_interaction?.rating !== null &&
      interactionsData?.my_interaction?.rating !== undefined,
    ) || Boolean(interactionsData?.my_interaction?.comment);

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
  }, [interactionsData, poiId]);

  const saveMutation = useMutation({
    mutationFn: saveInteraction,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["poi-interactions", poiId] });
      queryClient.invalidateQueries({ queryKey: ["my-activity"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deletePoiReview(poiId),
    onSuccess: () => {
      setRating(0);
      setReviewText("");
      queryClient.invalidateQueries({ queryKey: ["poi-interactions", poiId] });
      queryClient.invalidateQueries({ queryKey: ["my-activity"] });
    },
  });

  const handleSaveReview = () => {
    saveMutation.mutate({
      poi_id: poiId,
      rating: rating > 0 ? rating : null,
      comment: reviewText.trim() || null,
    });
  };

  const handleToggleTravelList = () => {
    const nextState = !inTravelList;
    setInTravelList(nextState);
    saveMutation.mutate({
      poi_id: poiId,
      in_travel_list: nextState,
    });
  };

  const isBusy = saveMutation.isPending || deleteMutation.isPending;

  const placeholderUrl = `https://placehold.co/600x400/2c3e50/ffffff?text=${encodeURIComponent(
    poiDetails?.name || "Локація",
  )}`;

  return (
    <section className="animate-in fade-in slide-in-from-right-4 duration-200 relative">
      <div className="flex items-center justify-between mb-3">
        {hasActiveRecommendations ? (
          <Button
            variant="ghost"
            className="w-fit shadow-none -ml-3 text-primary hover:text-primary/80 h-8 px-3"
            onClick={onClose}
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Назад до рекомендацій
          </Button>
        ) : (
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Деталі об'єкта
          </span>
        )}

        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 shadow-none rounded-full"
          onClick={onClose}
        >
          <X className="w-4 h-4" />
        </Button>
      </div>

      {isPoiLoading || !poiDetails ? (
        <div className="py-12 text-center text-muted-foreground animate-pulse">
          Завантаження інформації про об'єкт...
        </div>
      ) : (
        <>
          <div className="w-full aspect-video rounded-lg overflow-hidden bg-muted mb-4 relative">
            <img
              src={poiDetails.photo_url || placeholderUrl}
              alt={poiDetails.name}
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = placeholderUrl;
              }}
            />
            <span className="absolute top-2 left-2 bg-background/90 backdrop-blur text-foreground px-2.5 py-1 rounded text-xs font-medium border">
              {CATEGORY_LABELS[poiDetails.primary_category] ||
                poiDetails.primary_category}
            </span>
            {interactionsData?.stats?.avg_rating && (
              <span className="absolute top-2 right-2 bg-background/90 backdrop-blur text-foreground px-2.5 py-1 rounded text-xs font-semibold border flex items-center gap-1">
                <Star className="w-3.5 h-3.5 fill-primary text-primary" />
                {interactionsData.stats.avg_rating} (
                {interactionsData.stats.ratings_count})
              </span>
            )}
          </div>
          <h3 className="font-bold text-2xl mb-1.5 leading-tight">
            {poiDetails.name}
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mb-4">
            {poiDetails.region_name && <span>{poiDetails.region_name}</span>}
            <span>•</span>
            <span>
              {poiDetails.is_indoor === 1 ? "У приміщенні" : "Просто неба"}
            </span>
            {poiDetails.effort_level && (
              <>
                <span>•</span>
                <span>
                  {EFFORT_LABELS[poiDetails.effort_level] ||
                    poiDetails.effort_level}
                </span>
              </>
            )}
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground mb-6">
            {poiDetails.description && poiDetails.description.trim() !== ""
              ? poiDetails.description
              : poiDetails.ml_text && poiDetails.ml_text.trim() !== ""
                ? poiDetails.ml_text
                : "Детальний опис для цього об'єкта наразі відсутній."}
          </p>
          {user ? (
            <div className="bg-muted/30 border rounded-lg p-4 mb-6">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-medium">
                  {hasSavedReview ? "Ваш збережений відгук" : "Ваша оцінка"}
                </span>
                <div
                  className="flex gap-1"
                  onMouseLeave={() => setHoveredStar(0)}
                >
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className={`w-6 h-6 cursor-pointer transition-colors ${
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
                className="w-full h-24 p-3 text-sm bg-background border rounded-md resize-none focus:outline-none focus:ring-2 focus:ring-primary/50"
                placeholder="Поділіться враженнями про це місце..."
                value={reviewText}
                onChange={(e) => setReviewText(e.target.value)}
              />

              <div className="flex gap-2 mt-3">
                <Button
                  variant="default"
                  className="shadow-none flex-1"
                  disabled={isBusy || (rating === 0 && !reviewText.trim())}
                  onClick={handleSaveReview}
                >
                  {saveMutation.isPending ? "Збереження..." : "Зберегти"}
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

                <Button
                  variant={inTravelList ? "secondary" : "outline"}
                  className="shadow-none shrink-0"
                  disabled={isBusy}
                  onClick={handleToggleTravelList}
                >
                  {inTravelList ? (
                    <>
                      <BookmarkCheck className="w-4 h-4 mr-1.5 text-primary" />У
                      списку
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4 mr-1.5" />
                      Travel List
                    </>
                  )}
                </Button>
              </div>
            </div>
          ) : (
            <div className="bg-muted/30 border border-dashed rounded-lg p-4 mb-6 text-center">
              <p className="text-xs text-muted-foreground mb-2">
                Увійдіть в акаунт, щоб оцінювати локації та додавати їх у Travel
                List.
              </p>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="shadow-none"
              >
                <Link to="/login">Увійти</Link>
              </Button>
            </div>
          )}
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3 text-muted-foreground">
              <MessageSquareText className="w-4 h-4" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                Останні відгуки ({interactionsData?.reviews?.length || 0})
              </span>
            </div>

            {!interactionsData?.reviews?.length ? (
              <p className="text-xs text-muted-foreground py-3">
                Ще немає відгуків. Будьте першим, хто поділиться враженнями!
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {interactionsData.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="text-sm border-b last:border-b-0 pb-3"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-medium text-xs">
                        {rev.username}
                      </span>
                      {rev.rating && (
                        <div className="flex text-primary">
                          {Array.from({ length: rev.rating }).map((_, i) => (
                            <Star key={i} className="w-3 h-3 fill-current" />
                          ))}
                        </div>
                      )}
                    </div>
                    {rev.comment && (
                      <p className="text-muted-foreground text-xs leading-relaxed">
                        {rev.comment}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <Button asChild variant="secondary" className="w-full shadow-none">
            <Link to={`/poi/${poiDetails.id}`}>
              <div className="flex">
                Відкрити повну сторінку
                <ExternalLink className="w-4 h-4 ml-2" />
              </div>
            </Link>
          </Button>
        </>
      )}
    </section>
  );
};
