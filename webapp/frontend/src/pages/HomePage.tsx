import { Button } from "../components/ui/button";

export const HomePage = () => {
  return (
    <div className="max-w-6xl mx-auto w-full p-8 overflow-y-auto">
      {/* Hero секція */}
      <section className="mb-12 text-center py-12 border-b">
        <h1 className="text-4xl font-extrabold mb-4 tracking-tight">
          Відкривай Україну по-новому
        </h1>
        <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-6">
          Зберігай цікаві місця, оцінюй відвідані локації та отримуй
          персоналізовані рекомендації на основі твого смаку.
        </p>
        <Button size="lg" className="shadow-none">
          Створити Travel List
        </Button>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Популярні об'єкти */}
        <section className="md:col-span-2">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-semibold">Популярні локації тижня</h2>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {/* Заглушки карток POI */}
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="border rounded-lg p-4 bg-card hover:bg-muted/50 transition-colors cursor-pointer"
              >
                <div className="aspect-video bg-muted rounded-md mb-3"></div>
                <h3 className="font-bold">Національний музей {i}</h3>
                <p className="text-sm text-muted-foreground">Київ • Музей</p>
              </div>
            ))}
          </div>
        </section>

        {/* Активність спільноти */}
        <section>
          <h2 className="text-xl font-semibold mb-6">Останні відгуки</h2>
          <div className="flex flex-col gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="flex gap-4 p-3 border rounded-lg bg-card text-sm"
              >
                <div className="w-10 h-10 rounded-full bg-secondary shrink-0"></div>
                <div>
                  <p className="font-medium">
                    User{i}{" "}
                    <span className="text-muted-foreground font-normal">
                      оцінив 5/5
                    </span>
                  </p>
                  <p className="font-semibold text-primary">Львівська Опера</p>
                  <p className="text-muted-foreground mt-1 line-clamp-2">
                    Це було неймовірно! Рекомендую відвідати ввечері, коли
                    будівля підсвічується...
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
