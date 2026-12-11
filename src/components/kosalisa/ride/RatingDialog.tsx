"use client";

// Kosalisa - Boite de dialogue de notation (fin de course)
// (c) HenoBuild Entreprise - Tous droits reserves.
import { useState } from "react";
import { Star, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/lib/client/api";
import { useApp } from "@/stores/app-store";

export default function RatingDialog() {
  const rating = useApp((s) => s.ratingRide);
  const closeRating = useApp((s) => s.closeRating);
  const [value, setValue] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!rating || value < 1) return;
    setLoading(true);
    try {
      await api(`/api/rides/${rating.rideId}/rate`, {
        method: "POST",
        body: { rating: value, comment: comment.trim() || undefined },
      });
      toast.success("Merci ! Votre evaluation aide la communaute Kosalisa.");
      closeRating();
      setValue(0);
      setComment("");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Envoi impossible.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={!!rating} onOpenChange={(v) => !v && closeRating()}>
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle>Comment s&apos;est passee votre course ?</DialogTitle>
          <DialogDescription>
            Notez {rating?.driverName || "votre chauffeur"} — votre avis est verifie et public.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-center gap-1.5 py-2" role="radiogroup" aria-label="Note de 1 a 5 etoiles">
          {[1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              onClick={() => setValue(i)}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(0)}
              className="p-1.5 touch-target rounded-lg hover:scale-110 transition-transform"
              role="radio"
              aria-checked={value === i}
              aria-label={`${i} etoile${i > 1 ? "s" : ""}`}
            >
              <Star
                className={`w-8 h-8 transition-colors ${
                  i <= (hover || value) ? "fill-[#f5b301] text-[#f5b301]" : "text-muted-foreground/40"
                }`}
                aria-hidden
              />
            </button>
          ))}
        </div>
        <Textarea
          placeholder="Un commentaire (optionnel) : ponctualite, conduite, proprete..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          maxLength={400}
          rows={3}
        />
        <Button onClick={submit} disabled={value < 1 || loading} className="w-full h-11 font-semibold touch-target">
          {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Envoyer mon evaluation
        </Button>
      </DialogContent>
    </Dialog>
  );
}
