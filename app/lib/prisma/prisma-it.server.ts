/**
 * @param { Promise } promise
 * @param { Object= } errorExt - Additional Information you can pass to the err object
 * @return { Promise }
 */
function tryit<T, U = Error>(
  promise: Promise<T>,
  errorExt?: object
): Promise<[U, undefined] | [null, T]> {
  return promise
    .then<[null, T]>((data: T) => [null, data])
    .catch<[U, undefined]>((err: U) => {
      if (errorExt) {
        const parsedError = Object.assign({}, err, errorExt);
        return [parsedError, undefined];
      }

      return [err, undefined];
    });
}

/**
 * Return a query result/error tuple without closing the shared Prisma client.
 * Concurrent requests and deferred loaders may still be using its pool.
 *
 * @param promise
 * @param errorExt
 * @returns
 */
export function prismaIt<T, U = Error>(promise: Promise<T>, errorExt?: object) {
  return tryit(promise, errorExt);
}
