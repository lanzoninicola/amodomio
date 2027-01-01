import type { LoaderFunctionArgs } from '@remix-run/node';
import { completeGmailOAuth } from '~/domain/stock-movement/gmail.server';

export const loader = ({ request }: LoaderFunctionArgs) => completeGmailOAuth(request);
