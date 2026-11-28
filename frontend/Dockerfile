FROM nginx:alpine@sha256:df221db836e1754089190208cee7eeda94f233197056426eda74a43ab1abeac2

# copy frontend files to nginx html directory
COPY index.html /usr/share/nginx/html/
COPY script.js /usr/share/nginx/html/
COPY style.css /usr/share/nginx/html/

#copy custom nginx config to nginx conf.d directory. (reverse proxy configuration to backend service)
COPY nginx.conf /etc/nginx/conf.d/default.conf

# expose port 80 for nginx
EXPOSE 80

# Start nginx server in foreground
CMD ["nginx", "-g", "daemon off;"]
