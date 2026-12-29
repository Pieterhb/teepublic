import { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { 
  products, 
  getProductBySlug, 
  getRelatedProducts, 
  getRelatedCategoriesForProduct 
} from '@/lib/data';
import ProductGrid from '@/components/ProductGrid';

interface Props {
  params: Promise<{ slug: string }>;
}

// Precompute duplicate seo_title / meta_description values at build time so every product page
// has a unique <title> and <meta name="description"> without altering visible page content.
const duplicateSeoTitles = (() => {
  const counts = new Map<string, number>();
  for (const p of products) {
    if (p.seo_title) counts.set(p.seo_title, (counts.get(p.seo_title) ?? 0) + 1);
  }
  return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([k]) => k));
})();

const duplicateMetaDescriptions = (() => {
  const counts = new Map<string, number>();
  for (const p of products) {
    if (p.meta_description) counts.set(p.meta_description, (counts.get(p.meta_description) ?? 0) + 1);
  }
  return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([k]) => k));
})();

const duplicateBodyDescriptions = (() => {
  const counts = new Map<string, number>();
  for (const p of products) {
    const d = (p.description || '').trim();
    if (d) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return new Set(Array.from(counts.entries()).filter(([, c]) => c > 1).map(([k]) => k));
})();

function buildUniqueBodyDescription(product: NonNullable<ReturnType<typeof getProductBySlug>>): string {
  const rawDesc = (product.description || '').trim();
  if (rawDesc && !duplicateBodyDescriptions.has(rawDesc)) {
    return rawDesc;
  }

  const tagList = (product.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 5);
  const topicText = tagList.length > 0 ? ` Tagged under ${tagList.join(', ')}.` : '';
  const keywordText = product.primary_keyword ? ` part of our ${product.primary_keyword} collection,` : '';
  return `${product.title} is an original graphic design${keywordText} created for apparel and print-on-demand items via TeePublic.${topicText}`;
}

function getUniqueSeoMeta(product: NonNullable<ReturnType<typeof getProductBySlug>>) {
  const title =
    product.seo_title && !duplicateSeoTitles.has(product.seo_title)
      ? product.seo_title
      : product.title;

  const uniqueBody = buildUniqueBodyDescription(product);
  const baseDesc =
    product.meta_description && !duplicateMetaDescriptions.has(product.meta_description)
      ? product.meta_description
      : uniqueBody;

  return { title, description: baseDesc, uniqueBody };
}

export async function generateStaticParams() {
  // All 3,756 products (~7,991 total files) — well under Cloudflare's 20,000-file limit
  return products.map((product) => ({
    slug: product.slug,
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = getProductBySlug(slug);
  
  if (!product) return {};

  const imageUrl = product.image_url || 'https://blackpantherstore.co.za/logo.png';
  const { title, description } = getUniqueSeoMeta(product);

  return {
    title,
    description,
    alternates: {
      canonical: `https://blackpantherstore.co.za/design/${product.slug}`,
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      title,
      description,
      url: `https://blackpantherstore.co.za/design/${product.slug}`,
      type: 'website',
      images: [
        {
          url: imageUrl,
          alt: product.image_alt || product.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imageUrl],
    },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = getProductBySlug(slug);

  if (!product) {
    notFound();
  }

  const relatedProducts = getRelatedProducts(product.design_id);
  const relatedCategories = getRelatedCategoriesForProduct(product.design_id);

  const imageUrl = product.image_url || 'https://blackpantherstore.co.za/logo.png';
  const { description, uniqueBody } = getUniqueSeoMeta(product);

  // JSON-LD: BreadcrumbList + VisualArtwork (accurate for an artist design showcase linking to TeePublic,
  // avoiding hardcoded merchant prices that drift from TeePublic's live pricing/sales).
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://blackpantherstore.co.za' },
          { '@type': 'ListItem', position: 2, name: 'All Designs', item: 'https://blackpantherstore.co.za/designs' },
          { '@type': 'ListItem', position: 3, name: product.title, item: `https://blackpantherstore.co.za/design/${product.slug}` },
        ],
      },
      {
        '@type': 'VisualArtwork',
        name: product.title,
        image: imageUrl,
        description,
        identifier: String(product.design_id),
        url: `https://blackpantherstore.co.za/design/${product.slug}`,
        creator: {
          '@type': 'Organization',
          name: product.artist || 'The Black Panther',
        },
        sameAs: product.teepublic_url || undefined,
      }
    ]
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Schema Injection */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      
      {/* Breadcrumbs */}
      <div className="bg-white border-b border-slate-200 py-3 px-4">
        <div className="container mx-auto text-sm text-slate-500 flex items-center gap-2 flex-wrap">
          <Link href="/" className="hover:text-indigo-600 transition-colors">Home</Link>
          <span>/</span>
          <Link href="/designs" className="hover:text-indigo-600 transition-colors">All Designs</Link>
          <span>/</span>
          <span className="text-slate-900 font-medium truncate max-w-[200px] sm:max-w-xs">{product.title}</span>
        </div>
      </div>

      <main className="container mx-auto px-4 py-12">
        {/* Product Hero */}
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden mb-16">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-0">
            {/* Image Column */}
            <div className="bg-slate-100 relative aspect-square lg:aspect-auto flex items-center justify-center p-8 lg:p-16">
              <div className="relative w-full h-full max-w-lg aspect-square">
                {product.image_url && (
                  <Image
                    src={product.image_url}
                    alt={product.image_alt || product.title}
                    fill
                    className="object-contain drop-shadow-2xl hover:scale-105 transition-transform duration-700"
                    priority
                    sizes="(max-width: 1024px) 100vw, 50vw"
                  />
                )}
              </div>
            </div>
            
            {/* Details Column */}
            <div className="p-4 sm:p-8 lg:p-16 flex flex-col justify-center">
              <div className="inline-block max-w-full px-3 py-1 bg-indigo-50 text-indigo-700 font-semibold text-xs rounded-full uppercase tracking-wider sm:tracking-widest mb-6 w-fit break-words">
                {product.primary_keyword || 'Apparel'}
              </div>
              <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-slate-900 leading-tight mb-6 tracking-tight break-words hyphens-auto">
                {product.title}
              </h1>
              
              <div className="text-lg text-slate-600 mb-8 leading-relaxed space-y-4">
                <p>{uniqueBody}</p>
                <p>Available on apparel and prints by <span className="font-semibold text-slate-900">{product.artist || 'The Black Panther'}</span> via TeePublic.</p>
              </div>

              {/* Tags */}
              {product.tags && (
                <div className="mb-10">
                  <h2 className="text-sm font-semibold text-slate-900 uppercase tracking-wider mb-3">Tags</h2>
                  <div className="flex flex-wrap gap-2">
                    {product.tags.split(',').map((tag, i) => (
                      <span key={i} className="px-3 py-1 bg-slate-100 text-slate-600 rounded-lg text-sm border border-slate-200">
                        {tag.trim()}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* CTA */}
              <div className="mt-auto">
                <a 
                  href={product.teepublic_url} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="inline-flex items-center justify-center w-full lg:w-auto px-8 py-4 text-lg font-bold text-white bg-indigo-600 rounded-xl hover:bg-indigo-700 hover:shadow-lg hover:-translate-y-1 transition-all duration-300"
                >
                  Buy on TeePublic
                  <svg className="w-5 h-5 ml-2 -mr-1" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z" clipRule="evenodd" />
                  </svg>
                </a>
                <p className="text-xs text-slate-400 mt-4 text-center lg:text-left">
                  Secure checkout via TeePublic. Available in multiple colors and styles.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Related Categories Pills */}
        {relatedCategories.length > 0 && (
          <div className="mb-16 text-center">
            <h2 className="text-xl font-bold text-slate-900 mb-6">Explore Related Collections</h2>
            <div className="flex flex-wrap justify-center gap-3">
              {relatedCategories.map(cat => (
                <Link 
                  key={cat.slug} 
                  href={`/${cat.slug}`}
                  className="max-w-full text-center px-4 sm:px-5 py-2 sm:py-2.5 text-xs sm:text-base bg-white border border-slate-200 hover:border-indigo-300 text-slate-700 hover:text-indigo-700 rounded-full font-medium shadow-sm hover:shadow-md transition-all duration-300 break-words hyphens-auto"
                >
                  {cat.title}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Related Products Grid */}
        <div className="border-t border-slate-200 pt-8">
          <ProductGrid products={relatedProducts} title="You Might Also Like" />
        </div>
      </main>
    </div>
  );
}
