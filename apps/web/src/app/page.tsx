import { Page } from "@/components/Page";
import { ShortenForm } from "@/components/ShortenForm";

export default function LandingPage() {
  return (
    <>
      <Page action={{ href: "/login", label: "Sign in" }}>
        <div className="pt-12 sm:pt-24">
          <h1 className="text-4xl leading-tight font-medium tracking-tight">
            Make a long link short
          </h1>
          <ShortenForm />
        </div>
      </Page>
      <footer className="mx-auto flex w-full max-w-[688px] flex-wrap gap-x-6 gap-y-2 p-6 text-mute">
        <span className="flex-[1_1_200px]">Free and open source</span>
        <a href="https://github.com/norens/url-shortener" className="underline">
          GitHub
        </a>
        <a href="https://ko-fi.com/nazarfedyshyn" className="underline">
          Ko-fi
        </a>
      </footer>
    </>
  );
}
