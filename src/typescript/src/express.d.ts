/**
 * Minimal type declarations for express
 */

declare module 'express' {
  function e(): e.Application;
  namespace e {
    interface Application {
      listen(port: number, callback?: () => void): any;
      use(...args: any[]): Application;
      get(path: string, ...callbacks: any[]): Application;
      post(path: string, ...callbacks: any[]): Application;
      put(path: string, ...callbacks: any[]): Application;
      delete(path: string, ...callbacks: any[]): Application;
    }
    interface Request {
      body: any;
      params: Record<string, string>;
      query: Record<string, string>;
      method: string;
      path: string;
    }
    interface Response {
      status(code: number): Response;
      json(body: any): Response;
    }
    type NextFunction = (err?: any) => void;
  }
  export = e;
}

declare module 'cors' {
  function cors(options?: any): (req: any, res: any, next: any) => void;
  export = cors;
}
