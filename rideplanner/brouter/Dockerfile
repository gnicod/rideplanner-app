FROM eclipse-temurin:17-jre-alpine
WORKDIR /opt/brouter

ADD --checksum=sha256:023fec3ba997758e8cd7ab9e1bae52e962af3f00b57683e3de86b84ffad01532 https://github.com/abrensch/brouter/releases/download/v1.7.10/brouter-1.7.10.zip brouter.zip
RUN unzip -q brouter.zip && \
    mv brouter-1.7.10/profiles2 . && \
    mv brouter-1.7.10/brouter-1.7.10-all.jar brouter.jar && \
    rm -rf brouter.zip brouter-1.7.10

# Segments are mounted at runtime
VOLUME ["/segments4"]

EXPOSE 17777

# Args: <segmentdir> <profiledir> <customprofiledir> <port> <maxthreads>
CMD ["java", \
     "-Xmx768m", "-Xms128m", "-DmaxRunningTime=30", \
     "-Djava.io.tmpdir=/tmp", \
     "-cp", "brouter.jar", \
     "btools.server.RouteServer", \
     "/segments4", "profiles2", "profiles2", "17777", "4"]
