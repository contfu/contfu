// Starter collection types matching the output of:
//   bunx @contfu/cli integrations types <app-integration-id> > src/types/contfu.ts
//
// Replace this file by running the command above against your own app integration.

export type BlogPostsProps = {
  title: string;
  slug: string;
  published?: boolean;
  summary?: string;
};

export type Collections = {
  blogPosts: BlogPostsProps;
};
