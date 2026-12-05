cmake_minimum_required(VERSION 3.14)
project(yuga LANGUAGES CXX)

set(BINARY_NAME "yuga")

cmake_policy(SET CMP0063 NEW)

set(CMAKE_OSX_DEPLOYMENT_TARGET "10.15" CACHE STRING "Minimum macOS version")

add_subdirectory(${FLUTTER_MANAGED_DIR}/src/flutter flutter_assemble)
target_link_libraries(${BINARY_NAME} PRIVATE flutter_wrapper_flutter)
target_link_libraries(${BINARY_NAME} PRIVATE PkgConfig::GTK)
target_include_directories(${BINARY_NAME} PRIVATE "${FLUTTER_MANAGED_DIR}/src/flutter")

list(APPEND PLUGIN_BUNDLED_LIBRARIES)

foreach(plugin ${FLUTTER_PLUGIN_NAMES})
  add_subdirectory(${FLUTTER_MANAGED_DIR}/${plugin}/macos ${plugin}_plugin)
  list(APPEND PLUGIN_BUNDLED_LIBRARIES $<TARGET_FILE:${plugin}_plugin>)
  target_link_libraries(${BINARY_NAME} PRIVATE ${plugin}_plugin)
endforeach()

set_target_properties(${BINARY_NAME} PROPERTIES
  MACOSX_BUNDLE_INFO_PLIST "${CMAKE_CURRENT_SOURCE_DIR}/Runner/Info.plist"
  MACOSX_BUNDLE_GUI_IDENTIFIER "com.yuga.app"
  MACOSX_BUNDLE_BUNDLE_NAME "Yuga"
  MACOSX_BUNDLE_BUNDLE_VERSION "$(FLUTTER_BUILD_NUMBER)"
  MACOSX_BUNDLE_SHORT_VERSION_STRING "$(FLUTTER_BUILD_NAME)"
  OUTPUT_NAME "Yuga"
)
