import type { LoaderConfig } from 'fumadocs-core/source';
import * as Twoslash from 'fumadocs-twoslash/ui';
import * as AccordionComponents from 'fumadocs-ui/components/accordion';
import { Card as BaseCard, type CardProps } from 'fumadocs-ui/components/card';
import * as TabsComponents from 'fumadocs-ui/components/tabs';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import type { MDXComponents } from 'mdx/types';
import type { ReactElement, ReactNode } from 'react';
import { isNumber, isObject, isString, isValidArray } from 'toolbox-x/guards';
import type { Maybe } from 'toolbox-x/types';
import { Copy } from '@/components/copy';
import { Playground } from '@/components/playground';
import * as StepsComponents from '@/components/steps';
import type { CodeChildProps, PreProps, ShikiProps } from '@/types/index';

type Page = LoaderConfig['page'];

function isNodeCodeChild(node: unknown): node is ReactElement<CodeChildProps> {
	return isObject(node) && 'props' in node;
}

/** Recursively extracts raw text from a React node tree (Shiki spans → plain string). */
function extractText(node: ReactNode): string {
	if (isString(node) || isNumber(node)) return String(node);
	if (isValidArray<ReactNode>(node)) return node.map(extractText).join('');
	if (isNodeCodeChild(node)) return extractText(node.props.children);

	return '';
}

/** Fallback extractor when `fumadocs-mdx` compiles code blocks with `tokens: "html"`. */
function extractTextFromHtml(html?: string | TrustedHTML): string {
	if (!html) return '';

	return String(html)
		.replace(/<[^>]*>/g, '')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&');
}

export function getMDXComponents(components?: MDXComponents, pages: Page[] = []) {
	// biome-ignore lint/correctness/noComponentHookFactories: Need this inside this component
	function Card({ href, title, description, ...props }: CardProps) {
		const cleanHref = href?.split('#')[0]?.replace(/\/$/, '');
		const targetPage = cleanHref
			? pages.find((page) => page.url.replace(/\/$/, '') === cleanHref)
			: undefined;

		return (
			<BaseCard
				href={href}
				title={title ?? targetPage?.data.title}
				description={description ?? targetPage?.data.description}
				{...props}
			/>
		);
	}

	return {
		...defaultMdxComponents,
		...Twoslash,
		...TabsComponents,
		...StepsComponents,
		...AccordionComponents,
		Card,
		Playground,
		Copy,
		pre: (props: PreProps) => {
			const child = props.children;

			// Check for playground trigger: `runnable`, `pg`, or `data-pg` in meta/props/className
			const hasTrigger = (src: Maybe<ShikiProps & { className?: string }>) =>
				src?.runnable ||
				src?.className?.includes('runnable') ||
				src?.['data-runnable'] ||
				src?.['data-pg'] ||
				src?.meta?.includes('runnable') ||
				src?.meta?.includes('pg');

			const childProps: Maybe<CodeChildProps> = isNodeCodeChild(child)
				? child.props
				: undefined;

			const isRunnable = hasTrigger(props) || hasTrigger(childProps);

			let rawCode = props['data-code'] ?? '';
			if (!rawCode) {
				if (childProps) {
					rawCode =
						extractText(childProps.children) ||
						extractTextFromHtml(childProps.dangerouslySetInnerHTML?.__html);
				} else if (isString(child)) {
					rawCode = child;
				}
			}

			if (isRunnable && rawCode) {
				return <Playground code={rawCode.trim()} />;
			}

			return <defaultMdxComponents.pre {...props} />;
		},
		...components,
	} satisfies MDXComponents;
}

export const useMDXComponents = getMDXComponents;
